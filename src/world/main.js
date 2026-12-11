// Utịn in 3D, milestone 1: walk Obio Utịn (built in Blender by art-src/world/build_village.py), find your
// mother, hear her, and be sent down to the creek. The HUD, the stick, the talk box and the voices are the
// same ones the video game uses (src/utin).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import vn700 from '@fontsource/nunito/files/nunito-vietnamese-700-normal.woff2?url';
import vn800 from '@fontsource/nunito/files/nunito-vietnamese-800-normal.woff2?url';
import { DATA as D } from '../data/index.js';
import L from '../../data/world/village.json';
import { Input } from '../utin/input/Input.js';
import { Hud } from '../utin/hud/Hud.js';
import { Talk } from '../utin/hud/Talk.js';
import { QteView } from '../utin/qte/QteView.js';
import { createFishing } from './fishing.js';
import { dressVillage, loadSky, creekMaterial, finishing, HAZE } from './look.js';
import '../utin/utin.css';
import './world.css';

for (const [w, url] of [[700, vn700], [800, vn800]]) {
  const f = new FontFace('Nunito VN', `url(${url})`, { weight: String(w), unicodeRange: 'U+1EA0-1EF9' });
  f.load().then((ff) => document.fonts.add(ff)).catch(() => {});
}

const WALK = 2.1; // metres per second (a brisk walk)
const TALK_REACH = 2.7;
const half = L.size / 2;
const toMap = (x, z) => [((x + half) / L.size) * 100, ((z + half) / L.size) * 100];

// ---------------------------------------------------------------- page
const root = document.createElement('div');
root.className = 'utin';
document.body.append(root);
const canvasBox = document.createElement('div');
canvasBox.className = 'w-canvas';
root.append(canvasBox);

const input = new Input();
input.attachKeyboard(window);
const map = {
  river: [[toMap(L.creekX, 0)[0], 0], [100, 0], [100, 100], [toMap(L.creekX, 0)[0], 100]],
  huts: [...L.huts.map(([x, z]) => toMap(x, z)), ...L.houses.map(([x, z]) => toMap(x, z))],
  places: Object.fromEntries(Object.entries(L.places).map(([k, [x, z]]) => [k, toMap(x, z)])),
};
const hud = new Hud(root, { input, map, iconFor: () => null });
// lip sync: while a voice line plays, the speaker's mouth follows its Rhubarb timeline (voice/<line>.lips.json)
let lips = null; // { who: Person, cues: [[t, shape], ...] }
const talk = new Talk(hud.el, {
  input, D,
  onVoice: (on, line) => {
    lips = null;
    if (!on || !line?.voice) return;
    const who = line.speaker === 'player' ? player : people[line.speaker];
    if (!who) return;
    const want = { who, cues: null };
    lips = want;
    fetch(line.voice.replace(/\.m4a$/, '.lips.json')).then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (lips === want && j) want.cues = j.cues; }).catch(() => {});
  },
});
const qteView = new QteView(hud.el);

// ---------------------------------------------------------------- three.js
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
canvasBox.append(renderer.domElement);

const scene = new THREE.Scene();
const HORIZON = HAZE;
scene.fog = new THREE.FogExp2(HORIZON, 0.0085);
const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 400);

// sky: a big inside-out sphere, warm haze at the horizon, morning blue above
// (shown only until the real sky photo has loaded)
const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(300, 24, 12),
  new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color('#7fb3df') }, bottom: { value: HORIZON } },
    vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 p; void main(){ float h = clamp(normalize(p).y * 2.2, 0., 1.); gl_FragColor = vec4(mix(bottom, top, h), 1.); }',
  }),
);
scene.add(skyDome);
// the real sky: a photo of a partly cloudy morning that also lights everything (sun placed to match it)
const hemi = new THREE.HemisphereLight(0xfff0d4, 0x6a4326, 1.15);
scene.add(hemi);
loadSky(renderer, scene).then((hdr) => { if (hdr) { scene.remove(skyDome); hemi.intensity = 0.35; } });
const sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 120 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);
const SUN_DIR = new THREE.Vector3(30, 38, 18); // morning, from the east

// the creek: a wide sheet that ripples
const waterGeo = new THREE.PlaneGeometry(90, 160, 45, 80);
waterGeo.rotateX(-Math.PI / 2);
const water = new THREE.Mesh(waterGeo, creekMaterial());
water.position.set(L.creekX + 43, -1.05, 0);
water.receiveShadow = true;
scene.add(water);
const waterBase = Float32Array.from(waterGeo.attributes.position.array);

// the fire in the square
const fire = new THREE.Group();
const flameMat = (c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.9, depthWrite: false, fog: false });
const flames = [['#ffb347', 0.42, 1.1], ['#ff7a1f', 0.3, 0.9], ['#ffe08a', 0.18, 0.7]].map(([c, r, h], i) => {
  const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), flameMat(c));
  m.position.set(i === 1 ? 0.12 : -0.06 * i, h / 2 + 0.2, i === 2 ? 0.1 : 0);
  fire.add(m);
  return m;
});
const fireLight = new THREE.PointLight(0xff8a3a, 6, 9, 1.6);
fireLight.position.set(0, 1.1, 0);
fire.add(fireLight);
fire.position.set(L.fire[0], 0, L.fire[1]);
scene.add(fire);

// the guide arrow on the ground (pointing the way after the narrator speaks)
const arrowShape = new THREE.Shape([[0.9, 0], [0.1, -0.55], [0.1, -0.22], [-0.8, -0.22], [-0.8, 0.22], [0.1, 0.22], [0.1, 0.55]].map(([x, y]) => new THREE.Vector2(x, y)));
const guide = new THREE.Mesh(new THREE.ShapeGeometry(arrowShape), new THREE.MeshBasicMaterial({ color: '#ffc45f', transparent: true, opacity: 0.9, depthWrite: false }));
guide.rotation.x = -Math.PI / 2;
guide.visible = false;
const guideHolder = new THREE.Group();
guideHolder.add(guide);
scene.add(guideHolder);

// ---------------------------------------------------------------- the ground under your feet
const groundY = (x, z) => {
  const j = L.jetty;
  if (x >= j.from[0] - 0.3 && x <= j.to[0] && Math.abs(z - j.from[1]) <= j.w / 2) return 0.1;
  return x > L.creekX - 3 ? -Math.min(1.6, (x - (L.creekX - 3)) * 0.45) : 0;
};

const colliders = [
  ...L.huts.map(([x, z, r]) => ({ x, z, r: r + 0.35 })),
  ...L.houses.map(([x, z, w, d]) => ({ x, z, r: Math.hypot(w, d) * 0.42 })),
  ...L.palms.map(([x, z]) => ({ x, z, r: 0.45 })),
  ...L.bananas.map(([x, z]) => ({ x, z, r: 0.6 })),
  { x: L.fire[0], z: L.fire[1], r: 1.7 },
];
function collide(p) {
  for (const c of colliders) {
    const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz);
    if (d < c.r && d > 1e-4) { p.x = c.x + (dx / d) * c.r; p.z = c.z + (dz / d) * c.r; }
  }
  // the mother's compound wall, open toward the square
  const cw = L.compound, dx = p.x - cw.at[0], dz = p.z - cw.at[1], d = Math.hypot(dx, dz);
  let ang = (Math.atan2(dx, dz) * 180) / Math.PI;
  const off = Math.abs(((ang - cw.gapDeg + 540) % 360) - 180);
  if (off > cw.gapWidthDeg / 2 - 4 && Math.abs(d - cw.r) < 0.55 && d > 1e-4) {
    const r = d < cw.r ? cw.r - 0.55 : cw.r + 0.55;
    p.x = cw.at[0] + (dx / d) * r; p.z = cw.at[1] + (dz / d) * r;
  }
  // the creek: only the jetty goes out over the water
  const j = L.jetty;
  const onJetty = Math.abs(p.z - j.from[1]) <= j.w / 2 - 0.25 && p.x <= j.to[0] - 0.3;
  if (!onJetty && p.x > L.creekX - 0.8) p.x = L.creekX - 0.8;
  if (onJetty && p.x > j.to[0] - 0.3) p.x = j.to[0] - 0.3;
  const R = half - 8, rr = Math.hypot(p.x, p.z);
  if (rr > R) { p.x *= R / rr; p.z *= R / rr; }
}

// ---------------------------------------------------------------- people
// A villager is a rigged MakeHuman body with Mixamo motions (idle, walk, talk, talk2, greet, pull, sit).
// Walking and standing blend by speed; `act(name)` plays a motion until `act(null)`;
// `once(name)` plays one through. `pose(A, t)` can still bend bones by hand on top (the net throw):
// A holds swing angles in radians about the body's side-to-side axis, forward is positive.
const BONE = {
  spine: 'Spine1', armL: 'LeftArm', armR: 'RightArm', elbowL: 'LeftForeArm', elbowR: 'RightForeArm',
};
// Rhubarb's mouth shapes as mixes of the face shapes we keep (A closed ... H tongue up, X rest)
const MOUTH = {
  A: { press: 0.55 }, B: { open: 0.12, wide: 0.25 }, C: { open: 0.3, wide: 0.3 }, D: { open: 0.65, wide: 0.1 },
  E: { open: 0.3, round: 0.45 }, F: { open: 0.08, round: 0.85 }, G: { open: 0.1, press: 0.25 }, H: { open: 0.35 },
  X: {},
};
const WALK_CLIP_SPEED = 1.45; // metres per second the Mixamo walk covers at normal speed
const _q = new THREE.Quaternion();
class Person {
  constructor(gltf, { x, z, face = 0 }) {
    const obj = (this.obj = gltf.scene);
    this.b = {};
    const bones = {};
    obj.traverse((o) => {
      if (o.isSkinnedMesh) { o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true; }
      if (o.isBone) bones[o.name.replace(/^mixamorig:?/, '')] = o;
    });
    for (const [k, n] of Object.entries(BONE)) this.b[k] = bones[n];
    obj.updateMatrixWorld(true);
    this.rest = {}; this.axis = {};
    for (const [k, bone] of Object.entries(this.b)) {
      this.rest[k] = bone.quaternion.clone();
      this.axis[k] = new THREE.Vector3(1, 0, 0).applyQuaternion(bone.getWorldQuaternion(new THREE.Quaternion()).invert());
    }
    // face shapes (morph targets) on every part of the body mesh; brows and lashes cut out cleanly
    this.faces = [];
    obj.traverse((o) => {
      if (o.morphTargetDictionary) this.faces.push(o);
      if (o.material && /brow|lash/.test(o.material.name)) { o.material.alphaTest = 0.4; o.material.transparent = false; }
    });
    this.face = { open: 0, wide: 0, round: 0, press: 0, blinkL: 0, blinkR: 0 };
    this.mouth = { open: 0, wide: 0, round: 0, press: 0 };
    this.nextBlink = 1 + Math.random() * 3;
    this.mixer = new THREE.AnimationMixer(obj);
    this.clips = {};
    for (const c of gltf.animations) {
      // the hips height is kept; nothing else moves the body, so clips stay in place
      const a = this.mixer.clipAction(c);
      this.clips[c.name] = a;
    }
    this.cur = null;
    this.mode = null;
    this.fadeTo('idle', 0);
    this.pos = new THREE.Vector3(x, 0, z);
    this.yaw = (face * Math.PI) / 180;
    this.wantYaw = this.yaw;
    this.speed = 0;
    this.t = Math.random() * 10;
    this.clips.idle?.setEffectiveTimeScale(1).play();
    this.mixer.setTime(Math.random() * 5);
    scene.add(obj);
  }

  fadeTo(name, fade = 0.3) {
    const next = this.clips[name];
    if (!next || this.cur === next) return next;
    next.reset().setEffectiveWeight(1).play();
    if (this.cur) this.cur.crossFadeTo(next, fade, false);
    this.cur = next;
    return next;
  }

  /** Keep playing a motion (looping) until act(null). */
  act(name) { this.mode = name; if (name) this.fadeTo(name, 0.35); }

  /** Play a motion once, then go back to walking/standing. */
  once(name) {
    const a = this.clips[name];
    if (!a) return Promise.resolve();
    this.mode = name;
    a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true;
    this.fadeTo(name, 0.3);
    return new Promise((res) => {
      const done = (e) => {
        if (e.action !== a) return;
        this.mixer.removeEventListener('finished', done);
        a.setLoop(THREE.LoopRepeat, Infinity);
        if (this.mode === name) this.mode = null;
        res();
      };
      this.mixer.addEventListener('finished', done);
    });
  }

  faceTowards(x, z) { this.wantYaw = Math.atan2(x - this.pos.x, z - this.pos.z); }

  swing(k, angle) {
    const bone = this.b[k];
    if (bone) bone.quaternion.copy(this.rest[k]).multiply(_q.setFromAxisAngle(this.axis[k], angle));
  }

  update(dt) {
    this.t += dt;
    let dy = this.wantYaw - this.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.yaw += dy * Math.min(1, dt * 10);
    const moving = this.speed > 0.05;
    if (!this.mode) {
      const a = this.fadeTo(moving ? 'walk' : 'idle', 0.25);
      if (moving && a) a.setEffectiveTimeScale(THREE.MathUtils.clamp(this.speed / WALK_CLIP_SPEED, 0.6, 1.8));
    }
    this.mixer.update(dt);
    // blink every few seconds; the mouth eases toward whatever shape it was given
    this.nextBlink -= dt;
    if (this.nextBlink < 0) { this.blinkT = 0; this.nextBlink = 2 + Math.random() * 4; }
    if (this.blinkT != null) {
      this.blinkT += dt;
      const b = this.blinkT < 0.07 ? this.blinkT / 0.07 : Math.max(0, 1 - (this.blinkT - 0.07) / 0.1);
      this.face.blinkL = this.face.blinkR = b;
      if (this.blinkT > 0.17) this.blinkT = null;
    }
    const ease = Math.min(1, dt * 18);
    for (const k of Object.keys(this.mouth)) this.face[k] += (this.mouth[k] - this.face[k]) * ease;
    for (const m of this.faces) {
      for (const [k, v] of Object.entries(this.face)) {
        const i = m.morphTargetDictionary[k];
        if (i != null) m.morphTargetInfluences[i] = v;
      }
    }
    if (this.pose) {
      const A = {};
      this.pose(A, this.t);
      for (const key of Object.keys(A)) this.swing(key, A[key]);
    }
    this.obj.position.set(this.pos.x, groundY(this.pos.x, this.pos.z), this.pos.z);
    this.obj.rotation.y = this.yaw;
  }
}

// ---------------------------------------------------------------- loading
const start = document.createElement('div');
start.className = 'w-start';
start.innerHTML = '<div><h1>Utịn</h1><p>Obio Utịn · 3D preview</p><b>Loading…</b><small>Stick or WASD to walk · drag to turn the view · Space / E to talk</small></div>';
root.append(start);

const loader = new GLTFLoader();
const load = (url) => new Promise((res, rej) => loader.load(url, res, undefined, rej));

let player, people = {}, fishing = null;
const blockers = [];
const ids = ['player', ...Object.keys(L.people)];
Promise.all([load('world/village.glb'), ...ids.map((id) => load(`world/people/${id}.glb`))]).then(([village, ...folk]) => {
  village.scene.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = !o.name.startsWith('ground');
    o.receiveShadow = true;
    if (o.material?.name === 'ember') o.material.emissiveIntensity = 2.5;
  });
  dressVillage(village.scene);
  scene.add(village.scene);
  // things tall enough to block the view (palm crowns, roofs): hidden while the camera is inside them
  for (const o of village.scene.children) {
    const m = o.name.match(/^(palm|hut|house|banana)_/);
    if (!m) continue;
    const b = new THREE.Box3().setFromObject(o);
    const c = b.getCenter(new THREE.Vector3());
    blockers.push({ o, x: c.x, z: c.z, r: Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2 + 0.6, top: b.max.y });
  }
  const gltfOf = Object.fromEntries(ids.map((id, i) => [id, folk[i]]));
  player = new Person(gltfOf.player, { x: L.spawn[0], z: L.spawn[1], face: 180 });
  for (const [id, p] of Object.entries(L.people)) {
    people[id] = new Person(gltfOf[id], { x: p.at[0], z: p.at[1], face: p.face });
    colliders.push({ x: p.at[0], z: p.at[1], r: 0.55 });
  }
  fishing = createFishing({ scene, L, hud, input, qteView, player, waterY: water.position.y });
  start.querySelector('b').textContent = 'Tap to begin';
  start.addEventListener('click', begin, { once: true });
  addEventListener('keydown', function k(e) { if (e.code === 'Space' || e.code === 'Enter') { removeEventListener('keydown', k); begin(); } });
}).catch((e) => { start.querySelector('b').textContent = 'Could not load the village'; console.error(e); });

let begun = false;
function begin() {
  if (begun) return;
  begun = true;
  start.remove();
  talk.unlockVoice();
  hud.show(true);
  hud.setTime(1, 'Morning');
  hud.setHunger(80);
  hud.setQuest({ title: 'The Homecoming', text: "Find your mother's compound" });
  hud.setPrompt('Walk with the stick, or WASD · drag to turn the view');
  hud.minimap.setTarget(map.places.mother);
  setTimeout(() => hud.setPrompt(null), 7000);
}

// ---------------------------------------------------------------- camera: follows behind, drag to turn
let camYaw = 0; // 0 = looking north
let camDist = 9.5;
const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();
let drag = null;
renderer.domElement.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, id: e.pointerId }; });
addEventListener('pointermove', (e) => { if (drag && e.pointerId === drag.id) { camYaw -= (e.clientX - drag.x) * 0.006; drag.x = e.clientX; } });
addEventListener('pointerup', (e) => { if (drag?.id === e.pointerId) drag = null; });
renderer.domElement.addEventListener('wheel', (e) => { camDist = THREE.MathUtils.clamp(camDist + e.deltaY * 0.01, 5, 16); }, { passive: true });

// ---------------------------------------------------------------- talking
let busy = false;
let metMother = false;
let guideTo = null;
let reachedCreek = false;

async function walkTo(x, z) {
  return new Promise((resolve) => { autoWalk = { x, z, resolve }; });
}
let autoWalk = null;

let talkCam = null;
async function talkTo(id) {
  const who = people[id], spec = L.people[id];
  busy = true;
  hud.setTalk(null);
  hud.setAction(null);
  // walk round to stand in front of her, then face each other (no talking to someone's back)
  const fx = Math.sin(who.yaw), fz = Math.cos(who.yaw);
  const spot = { x: who.pos.x + fx * 1.35, z: who.pos.z + fz * 1.35 };
  const tmp = { x: spot.x, z: spot.z }; collide(tmp);
  await walkTo(tmp.x, tmp.z);
  player.faceTowards(who.pos.x, who.pos.z);
  who.faceTowards(player.pos.x, player.pos.z);
  // an over-the-shoulder shot, so you see her face while she speaks
  const dx = who.pos.x - player.pos.x, dz = who.pos.z - player.pos.z, dl = Math.hypot(dx, dz) || 1;
  const ux = dx / dl, uz = dz / dl;
  talkCam = {
    pos: new THREE.Vector3(player.pos.x - ux * 0.55 + uz * 0.75, 1.66, player.pos.z - uz * 0.55 - ux * 0.75),
    look: new THREE.Vector3(who.pos.x - uz * 0.1, 1.5, who.pos.z + ux * 0.1),
  };
  await new Promise((r) => setTimeout(r, 250));
  let turn = 0;
  const speaking = (lineId) => {
    const sp = D.dialogue.lines[lineId]?.speaker;
    const cast = { player, [id]: who };
    for (const [k, p] of Object.entries(cast)) {
      if (p.mode === 'greet') continue; // let the wave finish
      p.act(k === sp ? (turn % 2 ? 'talk2' : 'talk') : null);
    }
    turn++;
  };
  if (!metMother) {
    who.once('greet');
    await new Promise((r) => setTimeout(r, 1600));
    await talk.lines(D.dialogue.conversations[spec.conversation].lines, (lineId) => {
      speaking(lineId);
      if (D.dialogue.lines[lineId]?.narration) {
        guideTo = L.jetty.from;
        hud.setQuest({ title: 'Feed yourself', text: 'Go down to the creek and catch fish' });
        hud.minimap.setTarget(map.places.creek);
        hud.minimap.blink?.();
      }
    });
    metMother = true;
  } else {
    await talk.lines([spec.idle], speaking);
  }
  who.act(null); player.act(null);
  talkCam = null;
  busy = false;
}

input.on('action', (phase) => {
  if (phase !== 'down' || busy || !player || talk.open) return;
  if (canFishNow()) { goFishing(); return; }
  const n = nearest();
  if (n) talkTo(n);
});

const canFishNow = () => metMother && fishing && !fishing.state.done && fishing.canFish(player.pos);

async function goFishing() {
  busy = true;
  hud.setTalk(null);
  await walkTo(fishing.stand.x, fishing.stand.z);
  player.wantYaw = Math.PI / 2;
  const got = await fishing.run();
  if (got === 'missed') {
    hud.showCard('The fish got away', { ms: 3000, sub: 'Cast again when you are ready' });
  } else {
    fishCaught += got;
    hud.setQuest({ title: 'Learn to barter', text: 'Take your fish to Esuk Mba Market' });
    await hud.showCard(`${got} tilapia for tonight`, { ms: 4200, sub: 'Next milestone: Esuk Mba Market' });
  }
  busy = false;
}
let fishCaught = 0;

function nearest() {
  let best = null, bd = TALK_REACH;
  for (const [id, p] of Object.entries(people)) {
    const d = p.pos.distanceTo(player.pos);
    if (d < bd) { bd = d; best = id; }
  }
  return best;
}

// ---------------------------------------------------------------- the loop
const tmpV = new THREE.Vector3();
const clock = new THREE.Clock();
function frame() {
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.elapsedTime;

  if (player) {
    let mx = 0, mz = 0;
    if (autoWalk) {
      const dx = autoWalk.x - player.pos.x, dz = autoWalk.z - player.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.08) { const r = autoWalk.resolve; autoWalk = null; player.speed = 0; r(); }
      else { mx = dx / d; mz = dz / d; player.speed = WALK * 0.8; const step = Math.min(d, player.speed * dt); player.pos.x += mx * step; player.pos.z += mz * step; player.wantYaw = Math.atan2(mx, mz); }
    } else if (begun && !busy && !talk.open) {
      const v = input.vector();
      const len = Math.min(1, Math.hypot(v.x, v.y));
      if (len > 0.12) {
        // stick up = away from the camera
        const sx = v.x / Math.hypot(v.x, v.y), sz = v.y / Math.hypot(v.x, v.y);
        mx = sx * Math.cos(camYaw) + sz * Math.sin(camYaw);
        mz = -sx * Math.sin(camYaw) + sz * Math.cos(camYaw);
        player.speed = WALK * len;
        player.pos.x += mx * player.speed * dt;
        player.pos.z += mz * player.speed * dt;
        player.wantYaw = Math.atan2(mx, mz);
        collide(player.pos);
      } else player.speed = 0;
    }
    for (const p of [player, ...Object.values(people)]) p.mouth = { open: 0, wide: 0, round: 0, press: 0 };
    if (lips?.cues && !talk.audio.paused) {
      const t = talk.audio.currentTime;
      let shape = 'X';
      for (const [s0, sh] of lips.cues) { if (s0 > t) break; shape = sh; }
      lips.who.mouth = { open: 0, wide: 0, round: 0, press: 0, ...MOUTH[shape] };
    }
    player.update(dt);
    for (const p of Object.values(people)) {
      // she looks at you when you come close
      if (!busy && p.pos.distanceTo(player.pos) < 5) p.faceTowards(player.pos.x, player.pos.z);
      else if (!busy) p.wantYaw = (L.people[Object.keys(people).find((k) => people[k] === p)].face * Math.PI) / 180;
      p.update(dt);
    }

    // context button and the "Talk · name" pill above her head
    if (begun && !busy && !talk.open) {
      const n = nearest();
      if (canFishNow()) {
        hud.setAction('Fish', { pulse: true });
        tmpV.set(L.jetty.to[0] + 2, 0.3, L.jetty.from[1]).project(camera);
        const r = renderer.domElement.getBoundingClientRect();
        hud.setTalk('Cast your net', (tmpV.x * 0.5 + 0.5) * r.width, (-tmpV.y * 0.5 + 0.5) * r.height);
      } else if (n) {
        hud.setAction('Talk', { pulse: true });
        tmpV.copy(people[n].pos).setY(2.25).project(camera);
        const r = renderer.domElement.getBoundingClientRect();
        hud.setTalk(`Talk · ${L.people[n].name}`, (tmpV.x * 0.5 + 0.5) * r.width, (-tmpV.y * 0.5 + 0.5) * r.height);
      } else { hud.setAction('Explore', { enabled: false }); hud.setTalk(null); }
    }

    // guide arrow toward the creek, until he reaches the jetty
    if (guideTo && !reachedCreek) {
      const dx = guideTo[0] - player.pos.x, dz = guideTo[1] - player.pos.z, d = Math.hypot(dx, dz);
      guide.visible = d > 2.5 && !talk.open;
      const a = Math.atan2(dz, dx), pulse = 1.2 + Math.sin(t * 5) * 0.15;
      guideHolder.position.set(player.pos.x + Math.cos(a) * pulse, groundY(player.pos.x, player.pos.z) + 0.06, player.pos.z + Math.sin(a) * pulse);
      guideHolder.rotation.y = -a;
      guide.material.opacity = 0.65 + Math.sin(t * 5) * 0.25;
      if (player.pos.x > L.jetty.from[0] + 2) {
        reachedCreek = true; guide.visible = false; hud.minimap.setTarget(null);
        hud.showCard('The creek', { ms: 3600, sub: 'Walk to the end of the jetty and cast your net' });
      }
    }

    // camera
    const target = tmpV.set(player.pos.x, player.obj.position.y + 1.3, player.pos.z);
    const want = new THREE.Vector3(target.x + Math.sin(camYaw) * camDist, target.y + camDist * 0.62, target.z + Math.cos(camYaw) * camDist);
    const fc = fishing?.state.cam || talkCam;
    if (fc) want.copy(fc.pos);
    camPos.lerp(want, camPos.lengthSq() ? Math.min(1, dt * (fc ? 2.5 : 5)) : 1);
    camera.position.copy(camPos);
    camLook.lerp(fc ? fc.look : target, camLook.lengthSq() ? Math.min(1, dt * (fc ? 2.5 : 8)) : 1);
    camera.lookAt(camLook);
    for (const b of blockers) {
      // hide it if the camera is inside it, or it stands between the camera and him
      const cx = camera.position.x, cz = camera.position.z;
      const inside = Math.hypot(cx - b.x, cz - b.z) < b.r && camera.position.y < b.top + 1;
      const px = player.pos.x - cx, pz = player.pos.z - cz, len = Math.hypot(px, pz) || 1;
      const t = ((b.x - cx) * px + (b.z - cz) * pz) / (len * len);
      const between = t > 0.05 && t < 0.9 && Math.hypot(cx + px * t - b.x, cz + pz * t - b.z) < b.r * 0.75 && b.top > 2.5;
      b.o.visible = !(inside || between);
    }
    sun.position.copy(player.pos).add(SUN_DIR);
    sun.target.position.copy(player.pos);

    hud.minimap.setPlayer(toMap(player.pos.x, player.pos.z), (-(player.yaw) * 180) / Math.PI + 180);
  }

  fishing?.update(dt, t);

  // water ripples
  const pos = waterGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = waterBase[i * 3], z = waterBase[i * 3 + 2];
    pos.array[i * 3 + 1] = Math.sin(x * 0.7 + t * 1.3) * 0.05 + Math.cos(z * 0.5 + t * 0.9) * 0.05;
  }
  pos.needsUpdate = true;
  waterGeo.computeVertexNormals();

  // fire flicker
  flames.forEach((f, i) => { f.scale.set(1, 0.8 + Math.sin(t * (9 + i * 3) + i) * 0.18 + Math.random() * 0.08, 1); });
  fireLight.intensity = 5 + Math.sin(t * 13) * 1.2 + Math.random() * 0.8;

  water.material.userData.time.value = t;
  post.render();
  requestAnimationFrame(frame);
}

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  post.setSize(w, h);
  camera.aspect = w / h;
  camera.fov = w < h ? 62 : 48;
  camera.updateProjectionMatrix();
}
const QS = new URLSearchParams(location.search);
const post = finishing(renderer, scene, camera, { ao: !QS.has('lowfx') && !matchMedia('(pointer: coarse)').matches });
addEventListener('resize', resize);
resize();
requestAnimationFrame(frame);

if (new URLSearchParams(location.search).has('debug')) window.__world = { THREE, scene, camera, people, get player() { return player; }, get fishing() { return fishing; }, qteView, input, hud, talk, setMet: () => { metMother = true; } };
