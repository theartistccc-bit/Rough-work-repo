// Obio Utịn in 3D: shows the game (src/state, src/game/controller.js) in the Blender-built village.
// It does for 3D what src/scenes/WorldScene.js does for the 2D map: moves you and the villagers, runs the
// clock, lights the day and the night, finds what is near you, and plays the arrival and the compound
// scenes. Positions in the game state stay in the 2D map's pixels; data/world/village.json maps them to
// metres, so both versions read the same save.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import * as G from '../state/game.js';
import { darkness, gameMinutes, PHASE_LABEL } from '../systems/clock/clock.js';
import { speedMultiplier, hungerState } from '../systems/hunger/hunger.js';
import { standOffset } from '../systems/npc/schedule.js';
import L from '../../data/world/village.json';
import { Person } from './person.js';
import { dressVillage, loadSky, creekMaterial, finishing, safeLighting, diagnostics, HAZE } from './look.js';
import { palette, skyDome, riverMist, smoke, birds } from './atmosphere.js';
import { plantVillage } from './flora.js';

const WALK = 3.2; // metres per second at full stick, before hunger slows you
const NPC_WALK = 1.35;
const REACH = 2.6; // how close you must be to act on something
const PHASE_ICON = { morning: '☀', afternoon: '☀', evening: '◐', night: '☾' };

// ------------------------------------------------------------------ map <-> metres
const S = L.scale, [OX, OY] = L.origin;
export const toM = (px, py) => ({ x: (px - OX) * S, z: (py - OY) * S });
export const toPx = (x, z) => ({ x: Math.round(x / S + OX), y: Math.round(z / S + OY) });

// ------------------------------------------------------------------ the stage (made once, at load)
function makeStage(el, { D, lowfx }) {
  const W = D.world;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  el.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9fb6cf');
  scene.fog = new THREE.FogExp2(HAZE.clone(), 0.0085);
  const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 400);

  const hemi = new THREE.HemisphereLight(0xfff0d4, 0x6a4326, 1.15);
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 120 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  const moon = new THREE.DirectionalLight(0x9fb4ff, 0);
  moon.position.set(-20, 30, -10);
  scene.add(hemi, sun, sun.target, moon);
  // the photo sky only lights things; what you see is the painted dome, which follows the clock
  const sky = loadSky(renderer, scene).then((hdr) => { if (hdr) hemi.intensity = 0.35; scene.background = null; return hdr; });
  const dome = skyDome();
  scene.add(dome);

  // the river along the south of the village
  const riverZ = toM(0, W.riverY).z;
  const waterGeo = new THREE.PlaneGeometry(240, 70, 60, 18);
  waterGeo.rotateX(-Math.PI / 2);
  const water = new THREE.Mesh(waterGeo, creekMaterial());
  water.position.set(0, L.waterY, riverZ + 33);
  water.receiveShadow = true;
  scene.add(water);

  const post = finishing(renderer, scene, camera, { ao: !lowfx });
  const mist = riverMist(scene, { z: riverZ + 6, y: L.waterY });
  return { lowfx, dome, mist, renderer, scene, camera, hemi, sun, moon, water, waterGeo, waterBase: Float32Array.from(waterGeo.attributes.position.array), post, sky, riverZ };
}

// a fire: three flickering cones and a warm light
function makeFire(scale = 1) {
  const g = new THREE.Group();
  const mat = (c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.9, depthWrite: false, fog: false });
  g.userData.flames = [['#ffb347', 0.42, 1.1], ['#ff7a1f', 0.3, 0.9], ['#ffe08a', 0.18, 0.7]].map(([c, r, h], i) => {
    const m = new THREE.Mesh(new THREE.ConeGeometry(r * scale, h * scale, 7), mat(c));
    m.position.set(i === 1 ? 0.12 * scale : -0.06 * i * scale, (h / 2 + 0.2) * scale, i === 2 ? 0.1 * scale : 0);
    g.add(m);
    return m;
  });
  g.userData.light = new THREE.PointLight(0xff8a3a, 0, 12 * scale, 1.6);
  g.userData.light.position.set(0, 1.1 * scale, 0);
  g.add(g.userData.light);
  return g;
}

// how grassy the ground is at a point, from the Blender vertex colours (the same rule the ground shader uses)
function grassSampler(mesh) {
  const p = mesh.geometry.attributes.position, col = mesh.geometry.attributes.color;
  if (!col) return () => 0.3;
  mesh.updateMatrixWorld(true);
  const v = new THREE.Vector3(), pts = [];
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
    const r = col.getX(i), g = col.getY(i);
    const grass = THREE.MathUtils.smoothstep(g - r * 0.8, -0.02, 0.06);
    const path = (1 - THREE.MathUtils.smoothstep(r, 0.19, 0.255)) + THREE.MathUtils.smoothstep(g, 0.27, 0.38);
    pts.push([v.x, v.z, Math.max(0, 1 - path * 0.9)]);
    x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z);
  }
  const N = 160, grid = new Float32Array(N * N), cnt = new Uint16Array(N * N);
  const ix = (x) => Math.min(N - 1, Math.max(0, Math.floor(((x - x0) / (x1 - x0)) * N)));
  const iz = (z) => Math.min(N - 1, Math.max(0, Math.floor(((z - z0) / (z1 - z0)) * N)));
  for (const [x, z, w] of pts) { const k = iz(z) * N + ix(x); grid[k] += w; cnt[k]++; }
  return (x, z) => { const k = iz(z) * N + ix(x); return cnt[k] ? grid[k] / cnt[k] : 0.5; };
}

export class Village {
  /** Load the village and everyone in it; resolves with what the constructor needs. */
  static async load(el, { D, lowfx }) {
    const stage = makeStage(el, { D, lowfx });
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder); // the .glb files are packed with glTF-Transform
    const get = (url) => new Promise((res, rej) => loader.load(url, res, undefined, rej));
    const ids = ['player', ...Object.keys(D.npcs)];
    const UNDER = { fern_02: 2.4, calathea_orbifolia_01: 2.1, anthurium_botany_01: 1.9, pachira_aquatica_01: 1.3 };
    const [village, ...rest] = await Promise.all([get('world/village.glb'), ...ids.map((id) => get(`world/people/${id}.glb`)),
      ...Object.keys(UNDER).map((n) => get(`world/plants/${n}.glb`).catch(() => null))]);
    const folk = rest.slice(0, ids.length);
    // each scanned plant file holds a row of variants: split them, each standing at its own origin
    stage.undergrowth = [];
    rest.slice(ids.length).forEach((g, i) => {
      if (!g) return;
      const k = Object.values(UNDER)[i];
      for (const c of [...g.scene.children]) {
        const box = new THREE.Box3().setFromObject(c), ctr = box.getCenter(new THREE.Vector3());
        const v = new THREE.Group();
        c.position.x -= ctr.x; c.position.z -= ctr.z; c.position.y -= box.min.y;
        c.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
        v.add(c); v.userData.k = k;
        stage.undergrowth.push(v);
      }
    });
    await stage.sky;
    // phones: check lit surfaces really show, and switch off what draws them black
    stage.safety = safeLighting(stage.renderer, stage.scene);
    stage.envOK = !!stage.scene.environment;
    if (new URLSearchParams(location.search).has('diag')) diagnostics(stage.renderer, { 'lit test': stage.safety.report.first.toFixed(2), 'switched off': stage.safety.off.join(', ') || 'nothing' });
    return { stage, village, folk: Object.fromEntries(ids.map((id, i) => [id, folk[i]])) };
  }

  constructor({ stage, village, folk }, { D, state, ui, controller, touch }) {
    Object.assign(this, stage, { D, state, ui, controller, touch });
    controller.scene = this;
    const W = D.world;

    // ---------------- the village model
    const root = village.scene;
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = !o.name.startsWith('ground');
      o.receiveShadow = true;
      if (o.material?.name === 'ember') o.material.emissiveIntensity = 2.5;
    });
    dressVillage(root);
    this.scene.add(root);
    this.node = (name) => root.getObjectByName(name);
    this.hutParts = {};
    for (const part of ['walls', 'door', 'roof']) this.hutParts[part] = [this.node(`player_hut_${part}`), this.node(`player_hut_${part}_broken`)];
    this.colliders = [];
    this.blockers = [];
    root.updateMatrixWorld(true);
    for (const o of root.children) this.addCollider(o);
    // real plants where the model marks them (the simple ones stay hidden, for collisions)
    const spots = { palm: [], tree: [], bush: [], banana: [] };
    for (const o of root.children) {
      const kind = /^(palm|tree|bush|banana)_/.exec(o.name)?.[1];
      if (!kind) continue;
      const b = kind === 'palm' || kind === 'tree' ? this.trunkBase(o) : new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
      spots[kind].push({ x: b.x, z: b.z });
      o.visible = false;
    }
    this.blockers = this.blockers.filter((b) => !/^(tree|palm)_/.test(b.o.name));
    const groundMesh = root.children.find((o) => o.isMesh && o.material?.name === 'ground_white');
    const grassy = groundMesh ? grassSampler(groundMesh) : () => 0.3;
    const keepClear = [...Object.values(W.places), ...(W.spots || [])].map((p) => toM(p.x, p.y));
    const segs = (W.paths || []).flatMap((pl) => pl.slice(1).map((q, i) => [toM(pl[i][0], pl[i][1]), toM(q[0], q[1])]));
    const nearPath = (x, z) => segs.some(([a, b]) => {
      const vx = b.x - a.x, vz = b.z - a.z, k = THREE.MathUtils.clamp(((x - a.x) * vx + (z - a.z) * vz) / (vx * vx + vz * vz), 0, 1);
      return Math.hypot(a.x + vx * k - x, a.z + vz * k - z) < 1.8;
    });
    this.flora = plantVillage({
      scene: this.scene, at: spots, groundY: (x, z) => this.groundY(x, z), riverZ: this.riverZ, undergrowth: stage.undergrowth,
      grassy, grassCount: this.lowfx ? 6000 : 14000, underCount: this.lowfx ? 450 : 900, bounds: { x: (W.width * S) / 2, z: (W.height * S) / 2 },
      avoid: (x, z) => this.colliders.some((c) => Math.hypot(x - c.x, z - c.z) < c.r + 0.3) || keepClear.some((p) => Math.hypot(x - p.x, z - p.z) < 2.2) || nearPath(x, z),
    });
    // smoke from a few cooking fires, birds crossing the sky
    const huts = this.blockers.filter((b) => /^hut_/.test(b.o.name));
    this.smoke = smoke(this.scene, huts.filter((_, i) => i % 2 === 0).slice(0, 7).map((b) => ({ x: b.x + 0.6, y: b.top - 0.4, z: b.z - 0.4 })));
    this.birds = birds(this.scene);

    const dockProp = W.props.find((p) => p.sprite === 'dock');
    const d0 = toM(dockProp.x, dockProp.y);
    this.dock = { x: d0.x, z0: d0.z, z1: d0.z + L.dockLength };
    const halfW = (W.width * S) / 2, halfD = (W.height * S) / 2;
    this.bounds = { x0: -halfW - 3, x1: halfW + 3, z0: -halfD - 3 };
    this.heightEdge = { w: halfW + 14 - 18, d: halfD + 14 - 18 };

    // fires: the square (lit for the gathering) and your hearth (lit once the compound is yours)
    const sqFire = W.props.find((p) => p.id === 'square_fire'), hearth = W.props.find((p) => p.id === 'hearth');
    this.fire = makeFire(1);
    this.fire.position.set(toM(sqFire.x, sqFire.y).x, this.groundY(toM(sqFire.x, sqFire.y).x, toM(sqFire.x, sqFire.y).z), toM(sqFire.x, sqFire.y).z);
    this.hearthFire = makeFire(0.45);
    const hm = toM(hearth.x, hearth.y);
    this.hearthFire.position.set(hm.x, this.groundY(hm.x, hm.z) + 0.35, hm.z);
    this.scene.add(this.fire, this.hearthFire);

    // ---------------- people
    const gy = (x, z) => this.groundY(x, z);
    const sp = toM(state.player.x, state.player.y);
    this.player = new Person(folk.player, { x: sp.x, z: sp.z, face: 180, groundY: gy });
    this.scene.add(this.player.obj);
    this.npcs = {};
    for (const id of Object.keys(D.npcs)) {
      const p = new Person(folk[id], { x: 0, z: 0, groundY: gy });
      p.first = true;
      p.obj.scale.setScalar(L.heightScale?.[id] ?? 1);
      this.scene.add(p.obj);
      this.npcs[id] = p;
    }
    this.labels = document.createElement('div');
    this.labels.className = 'w-labels';
    document.getElementById('ui').prepend(this.labels);
    for (const [id, p] of Object.entries(this.npcs)) {
      p.label = document.createElement('span');
      p.label.textContent = D.npcs[id].name;
      this.labels.append(p.label);
    }

    // ---------------- the objective marker and the way-finding arrow
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.28), new THREE.MeshBasicMaterial({ color: '#ffc45f', fog: false }));
    gem.scale.y = 1.5;
    this.marker = gem;
    const arrowShape = new THREE.Shape([[0.9, 0], [0.1, -0.55], [0.1, -0.22], [-0.8, -0.22], [-0.8, 0.22], [0.1, 0.22], [0.1, 0.55]].map(([x, y]) => new THREE.Vector2(x, y)));
    const arrow = new THREE.Mesh(new THREE.ShapeGeometry(arrowShape), new THREE.MeshBasicMaterial({ color: '#ffc45f', transparent: true, opacity: 0.8, depthWrite: false }));
    arrow.rotation.x = -Math.PI / 2;
    this.arrow = new THREE.Group();
    this.arrow.add(arrow);
    this.scene.add(gem, this.arrow);

    // dust when you work, a dark veil for sleep
    this.puffs = [];
    this.veil = document.createElement('div');
    this.veil.className = 'w-veil';
    document.getElementById('ui').append(this.veil);

    // ---------------- talking: whoever speaks turns to you and moves as they talk
    const show = ui._showLine.bind(ui), adv = ui._advance.bind(ui);
    let turn = 0;
    ui._showLine = () => {
      show();
      const l = ui._sayQueue?.lines[ui._sayQueue.i];
      const who = l?.speaker === 'player' ? this.player : this.npcs[l?.speaker];
      this.talking = null;
      for (const p of [this.player, ...Object.values(this.npcs)]) if (p.mode === 'talk' || p.mode === 'talk2') p.act(null);
      if (who && who.pos.distanceTo(this.player.pos) < 9) {
        who.act(turn++ % 2 ? 'talk2' : 'talk');
        if (who !== this.player) { this.talking = who; who.faceTowards(this.player.pos.x, this.player.pos.z); this.player.faceTowards(who.pos.x, who.pos.z); }
      }
    };
    ui._advance = (skip) => {
      adv(skip);
      if (ui.dialogue.hidden) {
        this.talking = null;
        for (const p of [this.player, ...Object.values(this.npcs)]) if (p.mode === 'talk' || p.mode === 'talk2') p.act(null);
      }
    };

    // ---------------- input and camera
    this.keys = {};
    addEventListener('keydown', (e) => {
      this.keys[e.code] = true;
      if (e.repeat || ui.busy || this.cutscene) return;
      if (e.code === 'KeyE' || e.code === 'Space' || e.code === 'Enter') controller.interact(this.near);
    });
    addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    addEventListener('blur', () => { this.keys = {}; });
    this.camYaw = Math.PI; // looking south over the river at first
    this.camDist = 7.5;
    this.camPos = new THREE.Vector3();
    this.camLook = new THREE.Vector3();
    const cv = this.renderer.domElement;
    let drag = null;
    cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, id: e.pointerId }; });
    addEventListener('pointermove', (e) => { if (drag && e.pointerId === drag.id) { this.camYaw -= (e.clientX - drag.x) * 0.006; drag.x = e.clientX; } });
    addEventListener('pointerup', (e) => { if (drag?.id === e.pointerId) drag = null; });
    cv.addEventListener('wheel', (e) => { this.camDist = THREE.MathUtils.clamp(this.camDist + e.deltaY * 0.01, 5, 18); }, { passive: true });
    addEventListener('resize', () => this.resize());
    this.resize();

    // ---------------- start
    this.refreshHut();
    this.placeNpcs(true);
    this.lastPhase = G.phase(state, D);
    this.saveTimer = 0;
    this.clock = new THREE.Clock();
    if (!state.flags.arrived) this.arrival();
    else controller.morningNews();
    const loop = () => { this.frame(); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  // ------------------------------------------------------------------ the ground and what blocks you
  addCollider(o) {
    const n = o.name;
    const box = new THREE.Box3().setFromObject(o);
    const c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
    const add = (x, z, r) => this.colliders.push({ x, z, r });
    const u = o.userData || {};
    if (/^hut_/.test(n) && u.w) { // the walls, not the roof: round, or a row of circles along a rectangle
      if (u.round) add(u.cx, u.cz, u.w / 2 + 0.35);
      else {
        const a = THREE.MathUtils.degToRad(u.face || 0), ca = Math.cos(a), sa = Math.sin(a), rr = u.d / 2 + 0.3;
        for (let k = 0; k <= 3; k++) { const lx = -u.w / 2 + u.d / 2 + (k / 3) * (u.w - u.d); add(u.cx + lx * ca, u.cz - lx * sa, rr); }
      }
    } else if (/^hut_/.test(n)) add(c.x, c.z, Math.max(sz.x, sz.z) / 2 / 1.47 + 0.35);
    else if (/^fence_/.test(n) && u.posts) { // a post every metre, and one between
      const P = u.posts;
      for (let k = 0; k < P.length; k += 2) {
        add(P[k], P[k + 1], 0.3);
        if (k + 3 < P.length && Math.hypot(P[k + 2] - P[k], P[k + 3] - P[k + 1]) < 2) add((P[k] + P[k + 2]) / 2, (P[k + 1] + P[k + 3]) / 2, 0.3);
      }
    }
    else if (n === 'player_hut_walls') add(c.x, c.z, Math.max(sz.x, sz.z) / 2 + 0.35);
    else if (/^stall_/.test(n)) { add(c.x - 0.8, c.z, 1.0); add(c.x + 0.8, c.z, 1.0); }
    else if (/^(tree|palm)_/.test(n)) { const b = this.trunkBase(o); add(b.x, b.z, n.startsWith('tree') ? 0.55 : 0.42); }
    else if (/^bush_/.test(n)) add(c.x, c.z, 0.8);
    else if (/^banana_/.test(n)) add(c.x, c.z, 0.5);
    else if (n === 'firepit') add(c.x, c.z, 1.7);
    else if (n === 'hearth') add(c.x, c.z, 0.65);
    else if (n === 'woodpile') add(c.x, c.z, 1.0);
    else if (/^drying/.test(n)) add(c.x, c.z, Math.max(sz.x, sz.z) / 2 + 0.2);
    else if (/^pot_|^basket_/.test(n)) add(c.x, c.z, Math.max(0.45, Math.max(sz.x, sz.z) / 2 + 0.15));
    // tall things that hide you from the camera get see-through when in the way
    if (/^(hut_|player_hut|tree_|palm_|stall_)/.test(n)) this.blockers.push({ o, x: c.x, z: c.z, r: Math.max(sz.x, sz.z) / 2 + 0.4, top: box.max.y, hidden: false });
  }

  trunkBase(o) {
    let minY = Infinity; const pts = [];
    const v = new THREE.Vector3();
    o.traverse((m) => {
      if (!m.isMesh) return;
      const p = m.geometry.attributes.position;
      for (let i = 0; i < p.count; i += 3) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); pts.push(v.clone()); minY = Math.min(minY, v.y); }
    });
    const low = pts.filter((q) => q.y < minY + 0.35);
    return low.reduce((a, q) => ({ x: a.x + q.x / low.length, z: a.z + q.z / low.length }), { x: 0, z: 0 });
  }

  onDock(x, z) { return Math.abs(x - this.dock.x) <= 1.1 && z >= this.dock.z0 - 0.5 && z <= this.dock.z1; }

  /** Same shape as the ground built in art-src/world/build_village.py. */
  groundY(x, z) {
    if (this.dock && this.onDock(x, z) && z > this.riverZ - 2.2) return 0.1;
    const e = this.heightEdge ?? { w: 48 - 4, d: 32 - 4 };
    let h = Math.max(Math.abs(x) - e.w, -(z + e.d), 0) * 0.12;
    if (z > this.riverZ - 2) h -= Math.min(1.8, (z - (this.riverZ - 2)) * 0.55);
    return h;
  }

  collide(p, isPlayer = true) {
    for (const c of this.colliders) {
      const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz);
      if (d < c.r && d > 1e-4) { p.x = c.x + (dx / d) * c.r; p.z = c.z + (dz / d) * c.r; }
    }
    if (!isPlayer) return;
    // the river: only the dock goes out over the water
    const dk = this.dock;
    if (Math.abs(p.x - dk.x) < 0.85 && p.z > this.riverZ - 1.2) p.z = Math.min(p.z, dk.z1 - 0.35);
    else if (p.z > this.riverZ - 0.9) p.z = this.riverZ - 0.9;
    const b = this.bounds;
    p.x = THREE.MathUtils.clamp(p.x, b.x0, b.x1);
    p.z = Math.max(p.z, b.z0);
  }

  // ------------------------------------------------------------------ hooks the controller calls
  refreshHut() {
    for (const [part, [mended, broken]] of Object.entries(this.hutParts)) {
      const done = !!this.state.hut.parts[part]?.done;
      if (mended) mended.visible = done;
      if (broken) broken.visible = !done;
    }
  }

  fadeNight() {
    this.veil.classList.add('on');
    setTimeout(() => { this.placeNpcs(true); this.veil.classList.remove('on'); }, 700);
  }

  workPuff() {
    this.player.once('pull');
    for (let i = 0; i < 7; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.12 + Math.random() * 0.1, 6, 4),
        new THREE.MeshBasicMaterial({ color: '#d9c49a', transparent: true, opacity: 0.7, depthWrite: false }));
      const a = Math.random() * Math.PI * 2;
      m.position.set(this.player.pos.x + Math.cos(a) * 0.4, this.player.obj.position.y + 0.3, this.player.pos.z + Math.sin(a) * 0.4);
      m.userData.v = new THREE.Vector3(Math.cos(a) * 0.6, 0.8 + Math.random() * 0.6, Math.sin(a) * 0.6);
      m.userData.life = 0.8;
      this.scene.add(m);
      this.puffs.push(m);
    }
  }

  // ------------------------------------------------------------------ story scenes
  async arrival() {
    const { D, state, controller } = this;
    const W = D.world;
    this.cutscene = true;
    const canoe = this.node('canoe_1');
    const a = toM(W.canoeStart.x, W.canoeStart.y), b = canoe.position.clone();
    const yaw = Math.atan2(b.x - a.x, b.z - a.z);
    this.player.act('sit');
    const t0 = performance.now(), dur = 7000;
    await new Promise((done) => {
      this.cutsceneTick = () => {
        const k = Math.min(1, (performance.now() - t0) / dur), e = 1 - (1 - k) ** 2;
        canoe.position.set(a.x + (b.x - a.x) * e, b.y + Math.sin(performance.now() / 400) * 0.03, a.z + (b.z - a.z) * e);
        canoe.rotation.z = Math.sin(performance.now() / 300) * 0.02;
        this.player.pos.set(canoe.position.x, 0, canoe.position.z);
        this.player.yaw = this.player.wantYaw = yaw;
        this.player.obj.position.y = canoe.position.y - 0.45;
        if (k >= 1) { this.cutsceneTick = null; done(); }
      };
    });
    this.player.act(null);
    const sp = toM(W.playerSpawn.x, W.playerSpawn.y);
    this.player.pos.set(sp.x, 0, sp.z);
    this.player.faceTowards(this.npcs.okon.pos.x, this.npcs.okon.pos.z);
    this.camYaw = Math.PI * 0.75; // turn from the river toward the village
    const conv = controller.chapter.scripted.arrivalConversation;
    await controller.say(D.dialogue.conversations[conv].lines);
    this.cutscene = false;
    await controller.after(G.runConversation(state, D, conv));
  }

  async checkCompound() {
    const { D, state, controller, ui } = this;
    const sc = controller.chapter.scripted;
    if (!state.flags.arrived || state.flags.compound_given || ui.busy || this.cutscene) return;
    const t = sc.compoundTrigger;
    const place = toM(D.world.places[t.place].x, D.world.places[t.place].y);
    const npc = this.npcs[t.npc].pos;
    const npcThere = Math.hypot(npc.x - place.x, npc.z - place.z) < 4;
    const playerThere = Math.hypot(this.player.pos.x - place.x, this.player.pos.z - place.z) < t.radius * S;
    if (npcThere && playerThere) {
      this.cutscene = true;
      this.npcs[t.npc].faceTowards(this.player.pos.x, this.player.pos.z);
      await controller.say(D.dialogue.conversations[sc.compoundConversation].lines);
      this.cutscene = false;
      await controller.after(G.runConversation(state, D, sc.compoundConversation));
    }
  }

  // ------------------------------------------------------------------ villagers
  npcTargets() {
    const { D, state } = this;
    const out = {}, byPlace = {};
    for (const id of Object.keys(D.npcs)) {
      const e = G.npcEntry(state, D, id);
      (byPlace[e.place] ??= []).push(id);
      out[id] = e;
    }
    for (const [place, ids] of Object.entries(byPlace)) {
      const p = D.world.places[place] ?? D.world.places.away;
      const spread = place === D.festivals.moonlight.place ? 2.2 : 1;
      ids.forEach((id, i) => {
        const [ox, oy] = standOffset(i);
        const m = toM(p.x + ox * spread, p.y + oy * spread);
        out[id] = { ...out[id], ...m };
      });
    }
    return out;
  }

  placeNpcs(snap, dt = 0) {
    const targets = this.npcTargets();
    const edge = (this.D.world.width * S) / 2 + 1;
    for (const [id, p] of Object.entries(this.npcs)) {
      const t = targets[id];
      if (snap || p.first) { p.pos.set(t.x, 0, t.z); p.first = false; }
      const dx = t.x - p.pos.x, dz = t.z - p.pos.z, d = Math.hypot(dx, dz);
      if (d > 0.15 && dt) {
        if (d > 45 && !snap) p.pos.set(t.x, 0, t.z); // long trips happen off screen
        else {
          const step = NPC_WALK * dt * (t.escort ? 0.9 : 1);
          p.pos.x += (dx / d) * Math.min(step, d); p.pos.z += (dz / d) * Math.min(step, d);
          this.collide(p.pos, false);
          p.speed = NPC_WALK; p.wantYaw = Math.atan2(dx, dz);
        }
      } else {
        p.speed = 0;
        if (!this.ui.busy && p.pos.distanceTo(this.player.pos) < 4.5) p.faceTowards(this.player.pos.x, this.player.pos.z);
      }
      const arrived = d <= 0.15;
      p.obj.visible = !(t.hidden && arrived) && p.pos.x < edge;
      p.entry = t;
    }
  }

  // ------------------------------------------------------------------ the frame
  frame() {
    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.elapsedTime;
    const { D, state, ui, controller } = this;
    const paused = ui.busy || this.cutscene;

    if (!paused && state.flags.arrived) {
      const before = state.day;
      const msgs = G.advanceTime(state, D, gameMinutes(dt, D.rules.clock));
      if (msgs.length) { controller.sayMsgs(msgs).then(() => controller.morningNews()); this.placeNpcs(true); }
      if (state.day !== before) this.refreshHut();
    }

    this.cutsceneTick?.();
    if (!this.cutscene) this.move(paused ? 0 : dt);
    this.placeNpcs(false, paused ? 0 : dt);
    this.player.update(dt);
    for (const p of Object.values(this.npcs)) p.update(dt);
    if (this.cutsceneTick) this.player.obj.position.y = this.node('canoe_1').position.y - 0.45;

    this.light(t);
    this.findNear();
    this.updateMarker(t);
    this.checkCompound();
    this.phaseChange();
    this.updateLabels();
    for (const m of [...this.puffs]) {
      m.userData.life -= dt;
      m.position.addScaledVector(m.userData.v, dt);
      m.material.opacity = Math.max(0, m.userData.life);
      if (m.userData.life <= 0) { this.scene.remove(m); this.puffs.splice(this.puffs.indexOf(m), 1); }
    }

    const H = D.rules.hunger;
    const obj = controller.objective();
    ui.updateHud({
      day: state.day, phase: PHASE_LABEL[G.phase(state, D)], phaseIcon: PHASE_ICON[G.phase(state, D)],
      hunger: state.hunger, hungerLabel: hungerState(state.hunger, H).label, objective: obj?.title,
    });
    if (controller.pendingChapterEnd && !ui.busy) controller.chapterEnd();

    const px = toPx(this.player.pos.x, this.player.pos.z);
    state.player.x = px.x; state.player.y = px.y;
    this.saveTimer += dt;
    if (this.saveTimer > 20 && !paused) { this.saveTimer = 0; controller.save(); }

    this.updateCamera(dt);
    {
      const P = this.P, m = ((state.minutes % 1440) + 1440) % 1440;
      const mist = m < 640 ? THREE.MathUtils.smoothstep(640 - m, 0, 220) : m > 1060 ? 0.35 : 0;
      this.mist.update(dt, mist, P.fog.clone().lerp(P.sun, P.gold * 0.35).multiplyScalar(1 - P.night * 0.6));
      this.smoke.update(dt, t, 0.55 + P.gold * 0.45 - P.night * 0.25, P.fog.clone().lerp(new THREE.Color('#d8d2cc'), 0.5).multiplyScalar(1 - P.night * 0.7));
      this.birds.update(dt, t, this.player.pos, P.night < 0.5);
    }
    this.water.material.userData.time.value = t;
    this.flora.update(t);
    const pos = this.waterGeo.attributes.position, wb = this.waterBase;
    for (let i = 0; i < pos.count; i++) {
      pos.array[i * 3 + 1] = Math.sin(wb[i * 3] * 0.7 + t * 1.3) * 0.05 + Math.cos(wb[i * 3 + 2] * 0.5 + t * 0.9) * 0.05;
    }
    pos.needsUpdate = true;
    this.waterGeo.computeVertexNormals();
    this.post.render();
  }

  move(dt) {
    const k = this.keys, p = this.player;
    let sx = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
    let sy = (k.KeyS || k.ArrowDown ? 1 : 0) - (k.KeyW || k.ArrowUp ? 1 : 0);
    if (this.touch && (this.touch.vec.x || this.touch.vec.y)) { sx = this.touch.vec.x; sy = this.touch.vec.y; }
    const len = Math.min(1, Math.hypot(sx, sy));
    if (!dt || len < 0.12) { p.speed = 0; return; }
    // stick up = away from the camera
    const nx = sx / Math.hypot(sx, sy), nz = sy / Math.hypot(sx, sy);
    const c = Math.cos(this.camYaw), s = Math.sin(this.camYaw);
    const mx = nx * c + nz * s, mz = -nx * s + nz * c;
    p.speed = WALK * speedMultiplier(this.state.hunger, this.D.rules.hunger) * len;
    p.pos.x += mx * p.speed * dt;
    p.pos.z += mz * p.speed * dt;
    p.wantYaw = Math.atan2(mx, mz);
    this.collide(p.pos);
  }

  updateCamera(dt) {
    const p = this.player;
    const talk = this.talking;
    const dist = talk ? 3.6 : this.camDist;
    const target = new THREE.Vector3(p.pos.x, p.obj.position.y + 1.55, p.pos.z);
    if (talk) target.lerp(new THREE.Vector3(talk.pos.x, talk.obj.position.y + 1.4, talk.pos.z), 0.5);
    let yaw = this.camYaw;
    if (talk) { // look across the two of them, from your side
      const dx = talk.pos.x - p.pos.x, dz = talk.pos.z - p.pos.z;
      yaw = Math.atan2(-dx, -dz) + 0.6;
    }
    // come in closer rather than through a roof or a tree
    const at = (d) => new THREE.Vector3(target.x + Math.sin(yaw) * d, target.y + (talk ? 0.35 : d * 0.34), target.z + Math.cos(yaw) * d);
    const blocked = (v) => this.blockers.some((b) => Math.hypot(v.x - b.x, v.z - b.z) < b.r * 0.92 && v.y < b.top + 0.3);
    let d = dist;
    if (!talk) while (d > 2.6 && blocked(at(d))) d -= 0.25;
    const want = at(d);
    const first = !this.camPos.lengthSq();
    this.camPos.lerp(want, first ? 1 : Math.min(1, dt * (talk ? 4 : 5)));
    this.camLook.lerp(target, first ? 1 : Math.min(1, dt * 8));
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    // anything tall standing between the camera and you turns see-through
    const cx = this.camera.position.x, cz = this.camera.position.z;
    for (const b of this.blockers) {
      const inside = Math.hypot(cx - b.x, cz - b.z) < b.r && this.camera.position.y < b.top + 1;
      const vx = p.pos.x - cx, vz = p.pos.z - cz, L2 = vx * vx + vz * vz || 1;
      const k = THREE.MathUtils.clamp(((b.x - cx) * vx + (b.z - cz) * vz) / L2, 0, 1);
      const between = k > 0.05 && k < 0.95 && Math.hypot(cx + vx * k - b.x, cz + vz * k - b.z) < b.r * 0.8;
      const hide = inside || between;
      if (hide !== b.hidden) {
        b.hidden = hide;
        b.o.traverse((m) => {
          if (!m.isMesh) return;
          if (!m.userData.ownMat) { // its own copy, keeping the photo texture shader
            const src = m.material;
            m.material = src.clone();
            m.material.onBeforeCompile = src.onBeforeCompile;
            m.material.customProgramCacheKey = src.customProgramCacheKey;
            m.userData.ownMat = true;
          }
          m.material.transparent = hide; m.material.opacity = hide ? 0.22 : 1; m.material.depthWrite = !hide;
        });
      }
    }
  }

  light(t) {
    const { D, state } = this;
    const dark = darkness(state.minutes, D.rules.clock);
    const c = D.rules.clock;
    const day = 1 - dark;
    const P = palette(state.minutes);
    this.P = P;
    this.sun.intensity = P.sunI;
    this.sun.color.copy(P.sun);
    this.moon.intensity = P.night * 0.55;
    this.hemi.color.copy(P.hor).lerp(P.zen, 0.35).lerp(new THREE.Color('#ffffff'), 0.25);
    this.hemi.groundColor.set('#6a4326').lerp(P.sun, P.gold * 0.3);
    this.hemi.intensity = (this.envOK ? 0.45 : 1.15) * day + 0.12 * dark;
    this.scene.environmentIntensity = (0.75 - P.gold * 0.4) * day + 0.06 * dark;
    this.scene.fog.color.copy(P.fog);
    this.scene.fog.density = P.den;
    this.renderer.toneMappingExposure = P.exp;
    const sunDir = P.elev > -4 ? P.dir.clone().multiplyScalar(60) : new THREE.Vector3(30, 38, 18);
    this.sun.position.copy(this.player.pos).add(sunDir);
    this.sun.target.position.copy(this.player.pos);
    this.moon.position.copy(this.player.pos).add(new THREE.Vector3(-20, 30, -10));
    this.moon.target = this.sun.target;
    this.dome.position.copy(this.camera.position);
    this.dome.userData.set(P, t);
    const ws = this.water.material.userData.sky;
    ws.uZen.value.copy(P.zen); ws.uHor.value.copy(P.hor); ws.uSun.value.copy(P.sun); ws.uDir.value.copy(P.dir); ws.uSunI.value = P.sunI;
    this.post.mood?.(P.gold, P.night);
    const flick = 0.85 + Math.sin(t * 13) * 0.08 + Math.sin(t * 37) * 0.05;
    const gathering = G.gatheringOpen(state, D) || dark > 0.3;
    this.fire.visible = gathering;
    this.fire.userData.light.intensity = gathering ? 9 * flick * (0.4 + dark) : 0;
    const home = state.flags.compound_given && dark > 0.2;
    this.hearthFire.visible = home;
    this.hearthFire.userData.light.intensity = home ? 3 * flick : 0;
    for (const f of [this.fire, this.hearthFire]) {
      f.userData.flames.forEach((m, i) => { m.scale.set(1, 0.8 + Math.sin(t * (9 + i * 3) + i) * 0.18 + Math.random() * 0.08, 1); });
    }
  }

  findNear() {
    const { D, state, ui } = this;
    const p = this.player.pos;
    let best = null, bestD = REACH;
    for (const s of D.world.spots) {
      const m = toM(s.x, s.y), d = Math.hypot(p.x - m.x, p.z - m.z);
      if (d < bestD) { best = s; bestD = d; }
    }
    for (const [id, o] of Object.entries(this.npcs)) {
      if (!o.obj.visible) continue;
      const d = o.pos.distanceTo(p);
      if (d < bestD + 0.3) { best = { kind: 'npc', id }; bestD = d; }
    }
    // during the gathering the fire is the heart of the square: standing close to it beats the crowd
    const sq = D.world.spots.find((s) => s.type === 'square');
    if (sq && G.gatheringOpen(state, D)) {
      const m = toM(sq.x, sq.y);
      if (Math.hypot(p.x - m.x, p.z - m.z) < 4.5) best = { ...sq, label: 'Join the gathering' };
    }
    if (this.cutscene) best = null;
    this.near = best;
    const label = !best ? null : best.kind === 'npc' ? `Talk to ${D.npcs[best.id].name}` : best.label;
    ui.setPrompt(ui.busy || !label ? null : `${this.touch?.isTouch ? '' : 'E · '}${label}`);
    this.touch?.setLabel(best ? (best.kind === 'npc' ? 'Talk' : 'Act') : 'Act');
  }

  updateMarker(t) {
    const obj = this.controller.objective();
    let pos = null;
    if (obj?.complete.type === 'talk' && this.npcs[obj.complete.npc]?.obj.visible) {
      const n = this.npcs[obj.complete.npc];
      pos = new THREE.Vector3(n.pos.x, n.obj.position.y + 2.25, n.pos.z);
    } else if (obj?.target) {
      const pl = this.D.world.places[obj.target], m = toM(pl.x, pl.y);
      pos = new THREE.Vector3(m.x, this.groundY(m.x, m.z) + 2.6, m.z);
    }
    const show = !!pos && !this.cutscene && !this.ui.busy;
    this.marker.visible = show;
    this.arrow.visible = false;
    if (!show) return;
    this.marker.position.copy(pos).setY(pos.y + Math.sin(t * 4) * 0.12);
    this.marker.rotation.y = t * 1.5;
    // the arrow at your feet points the way while the goal is still far off
    const p = this.player.pos, dx = pos.x - p.x, dz = pos.z - p.z, d = Math.hypot(dx, dz);
    if (d > 9) {
      const a = Math.atan2(dz, dx), r = 1.25 + Math.sin(t * 5) * 0.12;
      this.arrow.visible = true;
      this.arrow.position.set(p.x + Math.cos(a) * r, this.player.obj.position.y + 0.06, p.z + Math.sin(a) * r);
      this.arrow.rotation.y = -a;
    }
  }

  updateLabels() {
    const r = this.renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector3();
    for (const p of Object.values(this.npcs)) {
      const near = p.obj.visible && p.pos.distanceTo(this.player.pos) < 8 && !this.ui.busy && !this.cutscene;
      p.label.hidden = !near;
      if (!near) continue;
      v.set(p.pos.x, p.obj.position.y + 2.0, p.pos.z).project(this.camera);
      if (v.z > 1) { p.label.hidden = true; continue; }
      p.label.style.transform = `translate(${(v.x * 0.5 + 0.5) * r.width}px, ${(-v.y * 0.5 + 0.5) * r.height}px) translate(-50%, -100%)`;
    }
  }

  phaseChange() {
    const p = G.phase(this.state, this.D);
    if (p === this.lastPhase) return;
    this.lastPhase = p;
    if (p === 'night') {
      this.ui.toast(`Night falls. The fire is lit in the ${this.D.world.places[this.D.festivals.moonlight.place].label.toLowerCase()}.`, 'new');
    }
    if (p === 'evening') this.ui.toast('The light turns gold. Evening.');
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.post.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 62 : 48;
    this.camera.updateProjectionMatrix();
  }
}
