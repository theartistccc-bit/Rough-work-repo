// Fishing off the end of the jetty: fish circle under the water, you time the cast (marker in the green,
// three tries), the net flies out and lands, then you tap fast to haul it in. Same rules as the video game
// (scenes.json "fishing" / "fish_haul"), played in the 3D creek.
import * as THREE from 'three';
import { createQte } from '../systems/qte/qte.js';

const CAST = { kind: 'timing', speed: 0.6, zone: [0.38, 0.66], attempts: 3 };
const HAUL = { kind: 'mash', perPress: 0.25, drain: 0.18, timeLimit: 3.2 };

export function createFishing({ scene, L, hud, input, qteView, player, waterY }) {
  const j = L.jetty;
  const stand = new THREE.Vector3(j.to[0] - 0.55, 0, j.from[1]);
  const spot = new THREE.Vector3(j.to[0] + 2.6, waterY, j.from[1]); // where the net lands
  const shoalAt = spot.clone();

  // ---- fish: dark shapes circling just under the surface, and now and then one jumps
  const shadowMat = new THREE.MeshBasicMaterial({ color: '#1d3a40', transparent: true, opacity: 0.45, depthWrite: false });
  const fishMat = new THREE.MeshStandardMaterial({ color: '#a9b4b3', roughness: 0.35, metalness: 0.3 });
  const fishBody = () => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), fishMat);
    body.scale.set(2.3, 0.85, 0.55);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.22, 4), fishMat);
    tail.rotation.z = Math.PI / 2;
    tail.position.x = -0.42;
    g.add(body, tail);
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    return g;
  };
  const shoal = Array.from({ length: 9 }, (_, i) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.28, 10), shadowMat);
    m.scale.set(1.8, 0.7, 1);
    m.rotation.x = -Math.PI / 2;
    scene.add(m);
    return { m, r: 0.8 + Math.random() * 2.4, a: (i / 9) * Math.PI * 2, s: 0.5 + Math.random() * 0.5, flee: 0 };
  });
  const jumper = fishBody();
  jumper.visible = false;
  scene.add(jumper);
  let jump = null, nextJump = 2.5;

  // ---- splashes
  const splashes = [];
  const splash = (at, size = 1) => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.32, 24), new THREE.MeshBasicMaterial({ color: '#e8f4f4', transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(at.x, waterY + 0.08, at.z);
    scene.add(ring);
    const drops = Array.from({ length: Math.round(8 * size) }, () => {
      const d = new THREE.Mesh(new THREE.SphereGeometry(0.05, 5, 4), ring.material);
      d.position.copy(ring.position);
      d.userData.v = new THREE.Vector3((Math.random() - 0.5) * 2.4, 2 + Math.random() * 2.2, (Math.random() - 0.5) * 2.4).multiplyScalar(size);
      scene.add(d);
      return d;
    });
    splashes.push({ ring, drops, t: 0, size });
  };

  // ---- the cast net: a weighted ring with a mesh of cord
  const net = new THREE.Group();
  const cord = new THREE.MeshBasicMaterial({ color: '#efe3c6', wireframe: true, transparent: true, opacity: 0.85 });
  const mesh = new THREE.Mesh(new THREE.ConeGeometry(1.25, 0.5, 18, 3, true), cord);
  mesh.rotation.x = Math.PI;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.04, 5, 24), new THREE.MeshStandardMaterial({ color: '#5b4a3a' }));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = -0.25;
  net.add(mesh, rim);
  net.visible = false;
  scene.add(net);
  const caught = [];

  // ---- one active animation at a time (a function of elapsed seconds; returns true when done)
  let anim = null;
  const play = (fn) => new Promise((resolve) => { anim = { fn, t: 0, resolve }; });
  const hands = () => new THREE.Vector3(player.pos.x + 0.35, 1.25, player.pos.z);

  // he swings the net: arms back, then out over the water
  const throwPose = (k) => {
    player.pose = (A) => {
      // both arms swing back, then up and out over the water
      const a = k < 0.35 ? -(k / 0.35) * 0.9 : -0.9 + ((k - 0.35) / 0.65) * 2.4;
      A.armL = a; A.armR = a; A.elbowL = A.elbowR = -0.15;
    };
  };

  async function castNet(good) {
    net.visible = true;
    net.scale.setScalar(0.2);
    const from = hands();
    const to = good ? spot.clone() : spot.clone().add(new THREE.Vector3(0.6 + Math.random() * 1.2, 0, (Math.random() - 0.5) * 3));
    await play((t) => {
      const k = Math.min(1, t / 0.9);
      throwPose(Math.min(1, t / 0.6));
      const fk = Math.max(0, (k - 0.3) / 0.7);
      net.position.lerpVectors(from, to, fk);
      net.position.y = THREE.MathUtils.lerp(from.y, to.y + 0.25, fk) + Math.sin(fk * Math.PI) * 2.2;
      net.scale.setScalar(0.2 + 0.8 * fk);
      net.rotation.y += 0.25;
      return k >= 1;
    });
    player.pose = null;
    splash(to, 1.2);
    if (!good) {
      for (const f of shoal) f.flee = 1; // they scatter
      await play((t) => { net.position.y = to.y + 0.25 - Math.min(0.5, t * 0.6); return t > 0.6; });
      // pull the empty net back
      const back = net.position.clone();
      await play((t) => { const k = Math.min(1, t / 0.7); net.position.lerpVectors(back, hands(), k); net.scale.setScalar(1 - 0.8 * k); return k >= 1; });
      net.visible = false;
    }
  }

  const state = { cam: null, done: false };

  async function run() {
    state.cam = {
      pos: new THREE.Vector3(stand.x - 3.2, 2.6, stand.z + 6.5),
      look: new THREE.Vector3(spot.x - 0.8, -0.2, spot.z - 0.3),
    };
    player.wantYaw = Math.PI / 2; // face the water
    hud.setPrompt('Tap Cast when the marker is in the green');
    hud.setAction('Cast', { pulse: true });
    hud.setTalk(null);
    const q = createQte(CAST);
    qteView.show(q);
    let throwing = false;
    const off = input.on('action', async (phase) => {
      if (phase !== 'down' || q.status !== 'running' || throwing) return;
      const r = q.press('action');
      if (!r) return;
      qteView.flash(r === 'hit' ? 'Got it!' : 'Too soon', r === 'hit');
      throwing = true;
      await castNet(r === 'hit');
      throwing = false;
    });
    ticking = () => { if (!throwing) q.update(tickDt); qteView.update(); };
    await until(() => q.status !== 'running' && !throwing);
    off();
    ticking = null;
    if (q.status !== 'success') {
      qteView.flash('The fish got away', false);
      await wait(1000);
      qteView.hide();
      hud.setPrompt(null);
      state.cam = null;
      return 'missed';
    }
    qteView.hide();
    // the shoal swims into the net
    for (const f of shoal) f.into = true;
    await wait(500);

    // haul: tap fast; the net rises toward the jetty as the gauge fills
    hud.setPrompt('Haul! Tap fast to pull the net in');
    hud.setAction('Haul', { pulse: true });
    const m = createQte(HAUL);
    qteView.show(m);
    hud.setGauge({ label: 'Net rising…', value: 0, color: '#4a90d9' });
    player.act?.('pull');
    const startAt = net.position.clone();
    const lift = new THREE.Vector3(stand.x + 0.9, 0.9, stand.z);
    for (let i = 0; i < 3; i++) {
      const f = fishBody();
      f.scale.setScalar(0.9 + Math.random() * 0.3);
      f.visible = false;
      scene.add(f);
      caught.push(f);
    }
    const off2 = input.on('action', (phase) => { if (phase === 'down') m.press('action'); });
    ticking = () => {
      m.update(tickDt);
      qteView.update();
      hud.setGauge({ label: 'Net rising…', value: m.fill, color: '#4a90d9' });
      const k = Math.max(m.fill, m.status === 'success' ? 1 : 0);
      net.position.lerpVectors(startAt, lift, k * 0.85);
      net.position.y = THREE.MathUtils.lerp(startAt.y - 0.1, lift.y, k);
      net.scale.setScalar(1 - 0.35 * k);
      caught.forEach((f, i) => {
        f.visible = k > 0.35;
        f.position.set(net.position.x + Math.cos(i * 2.1) * 0.3, net.position.y - 0.25, net.position.z + Math.sin(i * 2.1) * 0.3);
        f.rotation.z = Math.sin(clockT * 14 + i) * 0.6;
      });
    };
    await until(() => m.status !== 'running');
    off2();
    player.act?.(null);
    ticking = null;
    qteView.hide();
    const full = m.status === 'success';
    qteView.flash(full ? 'Full net!' : 'Some got away', full);
    hud.setGauge(null);
    hud.setAction(null);
    hud.setPrompt(null);
    if (!full) { const lost = caught.pop(); scene.remove(lost); }
    // swing the net onto the planks; the fish flop there, then go in the bag
    const fromNet = net.position.clone();
    const onPlanks = new THREE.Vector3(stand.x + 0.2, 0.25, stand.z + 0.7);
    await play((t) => {
      const k = Math.min(1, t / 0.7);
      net.position.lerpVectors(fromNet, onPlanks, k);
      net.position.y += Math.sin(k * Math.PI) * 0.6;
      caught.forEach((f, i) => { f.visible = true; f.position.set(net.position.x + (i - 1) * 0.35, Math.max(0.2, net.position.y - 0.1), net.position.z + (i % 2) * 0.2); });
      return k >= 1;
    });
    net.visible = false;
    await play((t) => {
      caught.forEach((f, i) => { f.rotation.z = Math.sin(t * 16 + i * 2) * 0.9 * Math.max(0, 1 - t / 2.2); f.position.y = 0.2 + Math.abs(Math.sin(t * 9 + i)) * 0.15 * Math.max(0, 1 - t / 2.2); });
      return t > 2.2;
    });
    const n = caught.length;
    caught.forEach((f) => scene.remove(f));
    caught.length = 0;
    hud.setPrompt(null);
    state.cam = null;
    state.done = true;
    for (const f of shoal) { f.into = false; f.flee = 0; }
    return n;
  }

  // ---- per-frame
  let ticking = null, tickDt = 0, clockT = 0;
  const waiters = [];
  const until = (cond) => new Promise((resolve) => waiters.push({ cond, resolve }));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  function update(dt, t) {
    tickDt = dt; clockT = t;
    ticking?.();
    if (anim) {
      anim.t += dt;
      if (anim.fn(anim.t)) { const r = anim.resolve; anim = null; r(); }
    }
    for (let i = waiters.length - 1; i >= 0; i--) if (waiters[i].cond()) { waiters[i].resolve(); waiters.splice(i, 1); }

    for (const f of shoal) {
      f.a += dt * f.s * (f.flee > 0 ? 3 : 1);
      f.flee = Math.max(0, f.flee - dt * 0.35);
      const r = f.into ? 0.4 : f.r + f.flee * 4;
      const want = new THREE.Vector3(shoalAt.x + Math.cos(f.a) * r, waterY + 0.04, shoalAt.z + Math.sin(f.a) * r * 0.8);
      f.m.position.lerp(want, Math.min(1, dt * (f.into ? 3 : 2)));
      f.m.rotation.z = -f.a + Math.PI / 2;
      f.m.material.opacity = f.into ? 0.6 : 0.45;
    }
    // a fish leaps now and then (tells you where they are)
    nextJump -= dt;
    if (!jump && nextJump <= 0 && !state.cam) {
      const a = Math.random() * Math.PI * 2, r = 1 + Math.random() * 2;
      jump = { t: 0, at: new THREE.Vector3(shoalAt.x + Math.cos(a) * r, waterY, shoalAt.z + Math.sin(a) * r), dir: Math.random() < 0.5 ? 1 : -1 };
      jumper.visible = true;
      splash(jump.at, 0.5);
    }
    if (jump) {
      jump.t += dt;
      const k = jump.t / 0.8;
      jumper.position.set(jump.at.x + jump.dir * k * 0.9, waterY + Math.sin(k * Math.PI) * 0.8, jump.at.z);
      jumper.rotation.set(0, jump.dir > 0 ? 0 : Math.PI, Math.cos(k * Math.PI) * 0.9 * jump.dir);
      if (k >= 1) { jumper.visible = false; splash(jumper.position, 0.4); jump = null; nextJump = 3 + Math.random() * 4; }
    }
    for (let i = splashes.length - 1; i >= 0; i--) {
      const s = splashes[i];
      s.t += dt;
      s.ring.scale.setScalar(1 + s.t * 5 * s.size);
      s.ring.material.opacity = Math.max(0, 0.9 - s.t * 1.1);
      for (const d of s.drops) { d.userData.v.y -= 9.8 * dt; d.position.addScaledVector(d.userData.v, dt); d.visible = d.position.y > waterY; }
      if (s.t > 0.9) { scene.remove(s.ring, ...s.drops); splashes.splice(i, 1); }
    }
  }

  /** Close enough to the end of the jetty to cast. */
  const canFish = (p) => p.x > j.to[0] - 2.2 && Math.abs(p.z - j.from[1]) < j.w;

  return { update, run, canFish, stand, state };
}
