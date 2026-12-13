// Plants. The village model only marks where each palm, tree, bush and banana stands; here they are rebuilt
// as proper game plants: palms with feathered fronds, bananas with torn leaves, broadleaf trees made of
// clumps of leaf cards, grass tufts, and real scanned ferns and leafy plants (Poly Haven, CC0) underneath.
// Leaf pictures are painted on canvases at load, so they cost no download. Everything is instanced and
// sways in the wind.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const rand = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
const R = (a, b) => a + (b - a) * rand();

// ------------------------------------------------------------------------------------------- painted leaves
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, wrap = false) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const green = (l = 0, h = 0) => `hsl(${100 + h + R(-10, 10)}, ${50 + R(-10, 12)}%, ${21 + l + R(-5, 6)}%)`;

function frondTexture() { // a palm frond seen from above: stalk up the middle, leaflets swept to the tip
  const [c, g] = canvas(256, 1024);
  g.lineCap = 'round';
  for (let i = 0; i < 96; i++) {
    const t = 0.04 + (i / 96) * 0.94, y = 1024 * (1 - t);
    const len = 128 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.05)), 0.55) * (1 - t * 0.25);
    for (const side of [-1, 1]) {
      const dead = rand() < 0.06;
      g.strokeStyle = dead ? `hsl(${36 + R(-5, 5)}, 45%, ${38 + R(-5, 5)}%)` : green(t * 8, t * 10);
      g.lineWidth = 13 + R(-2, 3);
      const tipX = 128 + side * len, tipY = y - len * 0.75;
      g.beginPath(); g.moveTo(128, y); g.quadraticCurveTo(128 + side * len * 0.55, y - len * 0.2, tipX, tipY); g.stroke();
      g.strokeStyle = 'rgba(255,255,200,0.18)'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(128, y); g.quadraticCurveTo(128 + side * len * 0.55, y - len * 0.2, tipX, tipY); g.stroke();
    }
  }
  g.strokeStyle = '#8a8450'; g.lineWidth = 7;
  g.beginPath(); g.moveTo(128, 1024); g.lineTo(128, 10); g.stroke();
  return tex(c);
}

function bananaTexture() { // one big leaf: bright, a pale midrib, fine side veins, wind tears, dry edges
  const [c, g] = canvas(256, 1024);
  const W = (t) => 118 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.08 + t * 0.95)), 0.5);
  g.beginPath();
  for (let i = 0; i <= 40; i++) { const t = i / 40; g.lineTo(128 - W(t), 1024 * (1 - t)); }
  for (let i = 40; i >= 0; i--) { const t = i / 40; g.lineTo(128 + W(t), 1024 * (1 - t)); }
  const gr = g.createLinearGradient(0, 0, 256, 0);
  gr.addColorStop(0, '#5e7a2a'); gr.addColorStop(0.45, '#7fa83a'); gr.addColorStop(0.55, '#7fa83a'); gr.addColorStop(1, '#58752a');
  g.fillStyle = gr; g.fill();
  g.strokeStyle = 'rgba(40,60,10,0.35)'; g.lineWidth = 1;
  for (let y = 20; y < 1010; y += 6) { const w = W(1 - y / 1024); g.beginPath(); g.moveTo(128, y); g.lineTo(128 - w, y - 30); g.moveTo(128, y); g.lineTo(128 + w, y - 30); g.stroke(); }
  g.strokeStyle = '#c9cf8a'; g.lineWidth = 6; g.beginPath(); g.moveTo(128, 1024); g.lineTo(128, 30); g.stroke();
  g.globalCompositeOperation = 'destination-out'; // tears along the veins
  for (let k = 0; k < 14; k++) {
    const y = R(80, 960), side = rand() < 0.5 ? -1 : 1, w = W(1 - y / 1024);
    g.lineWidth = R(1.5, 3.5); g.beginPath(); g.moveTo(128 + side * w * R(0.15, 0.5), y); g.lineTo(128 + side * (w + 4), y - 34); g.stroke();
  }
  g.globalCompositeOperation = 'source-atop'; // brown, dry edges
  g.strokeStyle = 'rgba(120,90,40,0.8)'; g.lineWidth = 8;
  g.beginPath(); for (let i = 0; i <= 40; i++) { const t = i / 40; g.lineTo(128 - W(t), 1024 * (1 - t)); } g.stroke();
  g.beginPath(); for (let i = 0; i <= 40; i++) { const t = i / 40; g.lineTo(128 + W(t), 1024 * (1 - t)); } g.stroke();
  return tex(c);
}

function clusterTexture() { // a cluster of broad leaves for tree canopies
  const [c, g] = canvas(256, 256);
  for (let i = 0; i < 150; i++) {
    const a = R(0, Math.PI * 2), d = Math.sqrt(rand()) * 96, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d;
    const L = R(26, 42), W = L * R(0.42, 0.55), rot = a + R(-0.8, 0.8);
    g.save(); g.translate(x, y); g.rotate(rot);
    g.fillStyle = green(R(-6, 10), R(-6, 14));
    g.beginPath(); g.moveTo(-L / 2, 0); g.quadraticCurveTo(0, -W, L / 2, 0); g.quadraticCurveTo(0, W, -L / 2, 0); g.fill();
    g.strokeStyle = 'rgba(255,255,210,0.22)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-L / 2, 0); g.lineTo(L / 2, 0); g.stroke();
    g.restore();
  }
  return tex(c);
}

function grassTexture() { // tufts of grass blades, dry tips
  const [c, g] = canvas(256, 128);
  for (let i = 0; i < 90; i++) {
    const x = R(10, 246), h = R(50, 124), lean = R(-30, 30);
    const gr = g.createLinearGradient(0, 128, 0, 128 - h);
    gr.addColorStop(0, `hsl(${80 + R(-6, 6)}, 40%, 18%)`); gr.addColorStop(0.6, `hsl(${92 + R(-8, 8)}, 48%, ${28 + R(-5, 6)}%)`);
    gr.addColorStop(1, `hsl(${rand() < 0.15 ? 55 : 88 + R(-8, 8)}, 45%, ${40 + R(-6, 8)}%)`);
    g.fillStyle = gr;
    g.beginPath(); g.moveTo(x - 2.5, 128); g.quadraticCurveTo(x + lean * 0.4, 128 - h * 0.6, x + lean, 128 - h); g.quadraticCurveTo(x + lean * 0.4 + 1, 128 - h * 0.6, x + 2.5, 128); g.fill();
  }
  return tex(c);
}

function barkTexture() { // palm trunk rings
  const [c, g] = canvas(64, 256);
  g.fillStyle = '#7a7266'; g.fillRect(0, 0, 64, 256);
  for (let y = 0; y < 256; y += 16) {
    g.fillStyle = `rgba(45,38,30,${R(0.12, 0.25)})`; g.fillRect(0, y + R(-1, 1), 64, R(1.5, 3));
    g.fillStyle = `rgba(190,180,160,${R(0.05, 0.12)})`; g.fillRect(0, y + 4, 64, 3);
  }
  for (let x = 0; x < 64; x += 3) { g.fillStyle = `rgba(40,35,28,${R(0.03, 0.1)})`; g.fillRect(x, 0, 1, 256); }
  for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(${rand() < 0.5 ? '30,25,15' : '150,140,110'},0.15)`; g.fillRect(R(0, 64), R(0, 256), R(1, 4), 1); }
  return tex(c, true);
}

// ------------------------------------------------------------------------------------------- wind
const WIND = { value: 0 };
/** Leaves sway: more the further from the plant's base, each plant out of step with the others. */
function sway(mat, amp, ref = 4) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev?.(sh, r);
    sh.uniforms.uWind = WIND;
    sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      {
        #ifdef USE_INSTANCING
          vec3 base = instanceMatrix[3].xyz;
        #else
          vec3 base = vec3(0.);
        #endif
        float ph = base.x * 0.37 + base.z * 0.23;
        float k = pow(max(transformed.y, 0.) / ${ref.toFixed(1)}, 1.6) * ${amp.toFixed(3)};
        transformed.x += (sin(uWind * 1.3 + ph) + sin(uWind * 2.9 + ph * 2.1) * 0.35) * k;
        transformed.z += cos(uWind * 1.1 + ph * 1.7) * k * 0.6;
        transformed.y += sin(uWind * 3.7 + ph + position.x) * k * 0.15;
      }`);
  };
  mat.customProgramCacheKey = () => 'sway' + amp + ref;
  return mat;
}
const leafMat = (map, amp, ref, extra = {}) => sway(new THREE.MeshStandardMaterial({
  map, alphaTest: 0.3, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.62, metalness: 0, ...extra,
}), amp, ref);

// ------------------------------------------------------------------------------------------- shapes
/** A bent strip, laid out along +x from the origin, rising then drooping, folded into a shallow V. */
function frondStrip(len, wid, rise, droop, fold, segs = 8) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, x = t * len;
    const y = rise * t * len - droop * (t * len) * (t * len);
    const w = wid;
    for (let j = 0; j < 3; j++) {
      const s = j - 1; // -1 left edge, 0 stalk, 1 right edge
      pos.push(x, y + (s ? fold * w * (1 - t * 0.6) : 0), s * w / 2);
      uv.push(0.5 + s * 0.5, t);
    }
    if (i) for (let j = 0; j < 2; j++) { const a = (i - 1) * 3 + j, b = a + 3; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

function palmParts(h) {
  // trunk: a gently curving tube, wider at the foot
  const lean = new THREE.Vector3(R(-1, 1), 0, R(-1, 1)).normalize().multiplyScalar(R(0.6, 1.8));
  const curve = new THREE.CatmullRomCurve3([0, 0.3, 0.65, 1].map((t) => new THREE.Vector3(lean.x * t * t, h * t, lean.z * t * t)));
  const trunk = new THREE.TubeGeometry(curve, 14, 0.2, 7, false);
  const p = trunk.attributes.position, uv = trunk.attributes.uv;
  for (let i = 0; i < p.count; i++) { // taper and a flared foot
    const t = uv.getX(i), c = curve.getPoint(t);
    const k = (1.15 - t * 0.35) * (1 + Math.max(0, 0.15 - t) * 4);
    p.setXYZ(i, c.x + (p.getX(i) - c.x) * k, p.getY(i), c.z + (p.getZ(i) - c.z) * k);
    uv.setXY(i, uv.getY(i), t * h * 0.45);
  }
  trunk.computeVertexNormals();
  const top = curve.getPoint(1);
  const fronds = [];
  const n = Math.round(R(13, 17));
  for (let k = 0; k < n; k++) {
    const up = k < 4; // a few young fronds still standing up in the middle
    const f = frondStrip(R(3.4, 4.6) * (up ? 0.8 : 1), R(1.5, 1.9), up ? R(0.9, 1.4) : R(0.15, 0.6), R(0.09, 0.16), 0.22);
    f.rotateZ(up ? 0.3 : R(-0.05, 0.25));
    f.rotateY((k / n) * Math.PI * 2 * 2.39 + R(-0.2, 0.2));
    f.translate(top.x, top.y, top.z);
    fronds.push(f);
  }
  const nuts = [];
  for (let k = 0; k < 5; k++) {
    const s = new THREE.SphereGeometry(0.14, 5, 3), a = k * 1.3;
    s.translate(top.x + Math.cos(a) * 0.22, top.y - 0.25 - (k % 2) * 0.1, top.z + Math.sin(a) * 0.22);
    nuts.push(s);
  }
  return { trunk, fronds: mergeGeometries(fronds), nuts: mergeGeometries(nuts) };
}

function bananaParts() {
  const h = R(1.6, 2.2);
  const stem = new THREE.CylinderGeometry(0.11, 0.17, h, 8); stem.translate(0, h / 2, 0);
  const leaves = [];
  const n = Math.round(R(7, 10));
  for (let k = 0; k < n; k++) {
    const len = R(1.7, 2.4);
    const f = frondStrip(len, R(0.55, 0.7), R(0.5, 1.4), R(0.18, 0.32), 0.08, 7);
    const stalk = new THREE.Matrix4().makeTranslation(0.25, 0, 0);
    f.applyMatrix4(stalk);
    f.rotateY((k / n) * Math.PI * 2 * 2.39 + R(-0.3, 0.3));
    f.translate(0, h - R(0, 0.35), 0);
    leaves.push(f);
  }
  return { stem, leaves: mergeGeometries(leaves) };
}

function canopyParts(big, lite = false) {
  const h = R(3, 4.4) * big;
  const lean = new THREE.Vector3(R(-0.6, 0.6), 0, R(-0.6, 0.6));
  const tubes = [], clumps = [];
  const trunkC = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(lean.x * 0.3, h * 0.5, lean.z * 0.3), new THREE.Vector3(lean.x, h, lean.z)]);
  tubes.push(new THREE.TubeGeometry(trunkC, lite ? 3 : 8, 0.26 * big, lite ? 4 : 7, false));
  const top = trunkC.getPoint(1);
  const nb = Math.round(R(3, 5));
  const ends = [top.clone().add(new THREE.Vector3(0, 1.2 * big, 0))];
  for (let b = 0; b < nb; b++) {
    const a = (b / nb) * Math.PI * 2 + R(-0.4, 0.4), out = R(1.6, 2.8) * big;
    const end = top.clone().add(new THREE.Vector3(Math.cos(a) * out, R(0.6, 1.8) * big, Math.sin(a) * out));
    const from = trunkC.getPoint(R(0.65, 0.95));
    tubes.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([from, from.clone().lerp(end, 0.5).add(new THREE.Vector3(0, 0.3, 0)), end]), lite ? 2 : 6, 0.12 * big, lite ? 3 : 5, false));
    ends.push(end);
  }
  for (const e of ends) { // a clump of crossed leaf cards round each branch end, normals pointing outward
    const r = R(1.6, 2.3) * big;
    for (let k = 0; k < (lite ? 11 : 22); k++) {
      const q = new THREE.PlaneGeometry(r * (lite ? 1.9 : 1.5), r * (lite ? 1.9 : 1.5));
      q.rotateX(R(0, Math.PI)); q.rotateY(R(0, Math.PI)); q.rotateZ(R(0, Math.PI));
      const o = new THREE.Vector3(R(-1, 1), R(-0.5, 0.8), R(-1, 1)).normalize().multiplyScalar(r * R(0.2, 0.75));
      q.translate(e.x + o.x, e.y + o.y, e.z + o.z);
      const p = q.attributes.position, nrm = q.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        const v = new THREE.Vector3(p.getX(i) - e.x, (p.getY(i) - e.y) * 1.3 + 0.4, p.getZ(i) - e.z).normalize();
        nrm.setXYZ(i, v.x, v.y, v.z);
      }
      clumps.push(q);
    }
  }
  return { wood: mergeGeometries(tubes), leaves: mergeGeometries(clumps), h };
}

// ------------------------------------------------------------------------------------------- instancing
/** Several shapes of one kind of plant, each drawn once per shape for all the places it stands. */
function plant(scene, variants, mats, spots, { shadow = true } = {}) {
  const groups = variants.map(() => []);
  spots.forEach((s, i) => groups[i % variants.length].push(s));
  const out = [];
  variants.forEach((v, vi) => {
    const list = groups[vi];
    if (!list.length) return;
    for (const [key, geo] of Object.entries(v)) {
      if (!geo?.isBufferGeometry) continue;
      const im = new THREE.InstancedMesh(geo, mats[key], list.length);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion();
      list.forEach((s, i) => {
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.rot ?? R(0, Math.PI * 2));
        m.compose(new THREE.Vector3(s.x, s.y, s.z), q, new THREE.Vector3().setScalar(s.s ?? 1));
        im.setMatrixAt(i, m);
      });
      im.castShadow = shadow; im.receiveShadow = true;
      im.computeBoundingSphere();
      scene.add(im); out.push(im);
    }
  });
  return out;
}

// ------------------------------------------------------------------------------------------- the village's plants
/**
 * Swap the model's simple plants for real ones and fill the village out.
 * groundY(x,z) gives the ground height; avoid(x,z) is true where nothing should grow (paths, huts, people).
 */
export function plantVillage({ scene, at, groundY, avoid, grassy, riverZ, undergrowth, grassCount = 2600, underCount = 900, bounds }) {
  const T = { frond: frondTexture(), banana: bananaTexture(), cluster: clusterTexture(), grass: grassTexture(), bark: barkTexture() };
  const M = {
    trunk: new THREE.MeshStandardMaterial({ map: T.bark, roughness: 0.95 }),
    fronds: leafMat(T.frond, 0.32, 9),
    nuts: new THREE.MeshStandardMaterial({ color: '#5a4a24', roughness: 0.7 }),
    stem: new THREE.MeshStandardMaterial({ color: '#6f7a3c', roughness: 0.8 }),
    leaves: leafMat(T.banana, 0.18, 2.6, { roughness: 0.5 }),
    wood: new THREE.MeshStandardMaterial({ color: '#4e3d2e', roughness: 1 }),
    canopy: leafMat(T.cluster, 0.12, 8, { roughness: 0.75 }),
    grass: leafMat(T.grass, 0.1, 0.6, { roughness: 0.9 }),
  };
  M.trunk.map.repeat.set(1, 1);

  // the far bank across the river: a strip of land with forest and palms, softened by the haze
  const farZ = riverZ + 42;
  const bankGeo = new THREE.PlaneGeometry(320, 70, 64, 10); bankGeo.rotateX(-Math.PI / 2);
  const bp = bankGeo.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i), z = bp.getZ(i);
    bp.setY(i, -0.55 + Math.min(1, (z + 35) / 8) * (1.2 + Math.sin(x * 0.05) * 1.5 + Math.sin(x * 0.13 + 1) * 0.6) + Math.max(0, z) * 0.12);
  }
  bankGeo.computeVertexNormals();
  const bank = new THREE.Mesh(bankGeo, new THREE.MeshStandardMaterial({ color: '#44502a', roughness: 1 }));
  bank.position.set(0, 0, farZ + 35); bank.receiveShadow = true;
  scene.add(bank);
  const bankY = (x, z) => -0.55 + Math.min(1, (z - farZ) / 8) * (1.2 + Math.sin(x * 0.05) * 1.5 + Math.sin(x * 0.13 + 1) * 0.6) + Math.max(0, z - farZ - 35) * 0.12;

  const palmSpots = at.palm.map((p) => ({ x: p.x, y: groundY(p.x, p.z), z: p.z, s: R(0.9, 1.15) }));
  const treeSpots = at.tree.map((p) => ({ x: p.x, y: groundY(p.x, p.z), z: p.z, s: R(0.95, 1.2) }));
  for (let x = -150; x < 150; x += R(2, 4)) { // far bank: river palms at the water, rainforest behind
    const z = farZ + R(1, 8);
    if (rand() < 0.55) palmSpots.push({ x, y: bankY(x, z), z, s: R(0.9, 1.35) });
    treeSpots.push({ x: x + R(-1, 1), y: bankY(x, z) - 2.2, z: z + R(0, 3), s: R(0.9, 1.3) }); // low bush at the water
    for (let row = 0; row < 3; row++) {
      const zz = farZ + 8 + row * 9 + R(-3, 3), xx = x + R(-2, 2);
      treeSpots.push({ x: xx, y: bankY(xx, zz), z: zz, s: R(1.8, 2.8) });
    }
  }
  // the forest that closes round the village on the land sides, several trees deep and tall
  if (bounds) {
    // forest floor beyond the village ground, out to the haze
    const edgeY = Math.min(groundY(0, -bounds.z + 0.5), groundY(-bounds.x + 0.5, 0), groundY(bounds.x - 0.5, 0)) - 0.12;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(420, 260).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#33421f', roughness: 1 }));
    floor.position.set(0, edgeY, riverZ - 3 - 130); floor.receiveShadow = true;
    scene.add(floor);
    groundY = ((gy) => (x, z) => (Math.abs(x) > bounds.x || z < -bounds.z ? edgeY : gy(x, z)))(groundY);
    for (let x = -bounds.x - 40; x < bounds.x + 40; x += R(3, 5)) for (let d = 0; d < 5; d++) {
      const z = -bounds.z - 2 - d * 6 - R(0, 4);
      treeSpots.push({ x: x + R(-1.5, 1.5), y: groundY(x, z) - (d === 0 ? 2.5 : 0), z, s: d === 0 ? R(1, 1.4) : R(1.8, 2.9) });
      if (rand() < 0.15) palmSpots.push({ x: x + R(-2, 2), y: groundY(x, z), z: z + 2, s: R(1, 1.3) });
    }
    for (const side of [-1, 1]) for (let z = -bounds.z - 30; z < riverZ - 2; z += R(3, 5)) for (let d = 0; d < 5; d++) {
      const x = side * (bounds.x + 2 + d * 6 + R(0, 4));
      treeSpots.push({ x, y: groundY(x, z) - (d === 0 ? 2.5 : 0), z: z + R(-1.5, 1.5), s: d === 0 ? R(1, 1.4) : R(1.8, 2.9) });
    }
    // and trees between the compounds: shade, as in any Efik village
    for (let i = 0; i < 400 && treeSpots.length < 2000; i++) {
      const x = R(-bounds.x, bounds.x), z = R(-bounds.z, riverZ - 4);
      if (avoid(x, z) || grassy(x, z) < 0.8 || rand() < 0.75) continue;
      if (rand() < 0.4) palmSpots.push({ x, y: groundY(x, z), z, s: R(0.9, 1.2) });
      else treeSpots.push({ x, y: groundY(x, z), z, s: R(1.1, 1.7) });
    }
  }

  const palmV = [0, 1, 2, 3].map(() => palmParts(R(7.5, 10.5)));
  const treeV = [0, 1, 2, 3].map(() => canopyParts(1));
  const treeLite = [0, 1, 2, 3].map(() => canopyParts(1, true));
  const banV = [0, 1, 2].map(() => bananaParts());
  const made = [];
  // only plants inside the village throw shadows (the shadow map covers a few dozen metres round you anyway)
  const inside = (p) => !bounds || (Math.abs(p.x) <= bounds.x + 2 && p.z >= -bounds.z - 2 && p.z < riverZ + 1);
  const trees = treeV.map((v) => ({ wood: v.wood, canopy: v.leaves }));
  made.push(...plant(scene, palmV, M, palmSpots.filter(inside)));
  made.push(...plant(scene, palmV, M, palmSpots.filter((p) => !inside(p)), { shadow: false }));
  made.push(...plant(scene, trees, M, treeSpots.filter(inside)));
  made.push(...plant(scene, treeLite.map((v) => ({ wood: v.wood, canopy: v.leaves })), M, treeSpots.filter((p) => !inside(p)), { shadow: false }));

  // bananas: the model's four, plus groves round the huts' backs
  const banSpots = at.banana.map((p) => ({ x: p.x, y: groundY(p.x, p.z), z: p.z }));
  for (const p of at.banana) for (let k = 0; k < 4; k++) {
    const x = p.x + R(-3, 3), z = p.z + R(-3, 3);
    if (!avoid(x, z)) banSpots.push({ x, y: groundY(x, z), z, s: R(0.7, 1.15) });
  }
  made.push(...plant(scene, banV.map((v) => ({ stem: v.stem, leaves: v.leaves })), M, banSpots));

  // undergrowth: scanned ferns and leafy plants where the model had bushes, round tree feet, and all over the green
  const under = [];
  for (const p of [...at.bush, ...at.tree]) {
    for (let k = 0; k < 6; k++) {
      const x = p.x + R(-2, 2), z = p.z + R(-2, 2);
      if (!avoid(x, z)) under.push({ x, y: groundY(x, z), z, s: R(0.9, 1.5) });
    }
  }
  for (let i = 0; i < 4000 && under.length < underCount; i++) {
    const x = R(-75, 75), z = R(-60, riverZ - 1);
    if (avoid(x, z) || rand() > grassy(x, z) * 0.9) continue;
    under.push({ x, y: groundY(x, z), z, s: R(0.8, 1.6) });
  }
  if (undergrowth?.length) {
    // heavy scans (saplings) only by the bushes; the light ones everywhere
    const tris = undergrowth.map((u) => { let n = 0; u.traverse((m) => { if (m.isMesh) n += (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3; }); return n; });
    const light = undergrowth.map((_, i) => i).filter((i) => tris[i] < 1200);
    const byVar = undergrowth.map(() => []);
    under.forEach((s, i) => { const pool = i < under.length * 0.15 || !light.length ? undergrowth.map((_, k) => k) : light; byVar[pool[i % pool.length]].push(s); });
    undergrowth.forEach((u, vi) => {
      const list = byVar[vi];
      if (!list.length) return;
      u.updateMatrixWorld(true);
      u.traverse((mesh) => {
        if (!mesh.isMesh) return;
        const im = new THREE.InstancedMesh(mesh.geometry, sway(mesh.material.clone(), 0.08, 1.2), list.length);
        const m = new THREE.Matrix4(), q = new THREE.Quaternion();
        list.forEach((s, i) => {
          q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), R(0, 6.3));
          m.compose(new THREE.Vector3(s.x, s.y, s.z), q, new THREE.Vector3().setScalar(s.s * u.userData.k)).multiply(mesh.matrixWorld);
          im.setMatrixAt(i, m);
        });
        im.castShadow = false; im.receiveShadow = true; im.computeBoundingSphere();
        scene.add(im); made.push(im);
      });
    });
  }

  // grass tufts: everywhere people don't walk
  const grassSpots = [];
  for (let i = 0; i < grassCount * 3 && grassSpots.length < grassCount; i++) {
    const x = R(-75, 75), z = R(-60, riverZ - 1.2);
    if (avoid(x, z) || rand() > grassy(x, z)) continue;
    grassSpots.push({ x, y: groundY(x, z) - 0.03, z, s: R(0.6, 1.3) });
  }
  const gq = new THREE.PlaneGeometry(1.5, 0.75); gq.translate(0, 0.36, 0);
  const gq2 = gq.clone().rotateY(Math.PI / 2);
  const tuft = mergeGeometries([gq, gq2]);
  tuft.computeVertexNormals();
  { const n = tuft.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); }
  made.push(...plant(scene, [{ grass: tuft }], M, grassSpots, { shadow: false }));

  return {
    update(t) { WIND.value = t; },
    count: { palms: palmSpots.length, trees: treeSpots.length, bananas: banSpots.length, undergrowth: under.length, grass: grassSpots.length },
  };
}
