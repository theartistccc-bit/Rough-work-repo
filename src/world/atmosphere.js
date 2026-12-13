// The air of the village: a painted sky that follows the clock (golden dawn and dusk, hazy noon, starry
// night), warm haze, mist lying on the river, smoke from the cooking fires and birds crossing the sky.
// light() in village.js asks palette() for the colours of the moment and hands them to everything here.
import * as THREE from 'three';

const C = (h) => new THREE.Color(h);
// minute of the day -> sun height (deg), colours, haze. Between keys everything is blended.
const KEYS = [
  { m: 240, elev: -14, zen: C('#060a1c'), hor: C('#151933'), sun: C('#ff7a3a'), sunI: 0, fog: C('#121630'), den: 0.007, exp: 1.25 },
  { m: 330, elev: -5, zen: C('#1c2448'), hor: C('#7a5a6a'), sun: C('#ff7a3a'), sunI: 0, fog: C('#5a4a5c'), den: 0.009, exp: 1.2 },
  { m: 375, elev: 3, zen: C('#4c6690'), hor: C('#ffad62'), sun: C('#ff9440'), sunI: 1.9, fog: C('#e7a070'), den: 0.0095, exp: 1.12 },
  { m: 450, elev: 13, zen: C('#6d90c2'), hor: C('#ffc88c'), sun: C('#ffbb72'), sunI: 2.6, fog: C('#efbd8e'), den: 0.007, exp: 1.06 },
  { m: 600, elev: 38, zen: C('#5f8fcc'), hor: C('#dfe3d6'), sun: C('#fff0da'), sunI: 3.0, fog: C('#bfcabb'), den: 0.0055, exp: 1.0 },
  { m: 840, elev: 62, zen: C('#5a8dd0'), hor: C('#dde2d8'), sun: C('#fff6e8'), sunI: 3.1, fog: C('#bcc8bc'), den: 0.0048, exp: 0.98 },
  { m: 960, elev: 34, zen: C('#6690c8'), hor: C('#ecd8ae'), sun: C('#ffe2b0'), sunI: 2.9, fog: C('#cfc8a6'), den: 0.006, exp: 1.0 },
  { m: 1050, elev: 12, zen: C('#6a7aa8'), hor: C('#ffb066'), sun: C('#ffa04c'), sunI: 2.5, fog: C('#eaa96c'), den: 0.007, exp: 1.06 },
  { m: 1110, elev: 2, zen: C('#3e4274'), hor: C('#ff7c3e'), sun: C('#ff6a2c'), sunI: 1.5, fog: C('#c46e4c'), den: 0.008, exp: 1.12 },
  { m: 1170, elev: -9, zen: C('#0b1030'), hor: C('#2a2346'), sun: C('#ff6a2c'), sunI: 0, fog: C('#1c1a36'), den: 0.007, exp: 1.25 },
  { m: 1440, elev: -20, zen: C('#060a1c'), hor: C('#151933'), sun: C('#ff7a3a'), sunI: 0, fog: C('#121630'), den: 0.007, exp: 1.25 },
];

const out = { zen: new THREE.Color(), hor: new THREE.Color(), sun: new THREE.Color(), fog: new THREE.Color(), dir: new THREE.Vector3() };
/** Colours and sun for a minute of the day (any day: minutes wrap). */
export function palette(minutes) {
  const m = ((minutes % 1440) + 1440) % 1440;
  let a = KEYS[0], b = KEYS[KEYS.length - 1];
  if (m < KEYS[0].m) { a = KEYS[KEYS.length - 1]; b = KEYS[0]; }
  for (let i = 0; i < KEYS.length - 1; i++) if (m >= KEYS[i].m && m < KEYS[i + 1].m) { a = KEYS[i]; b = KEYS[i + 1]; break; }
  const span = (b.m - a.m + 1440) % 1440 || 1;
  const k = THREE.MathUtils.smoothstep(((m - a.m + 1440) % 1440) / span, 0, 1);
  const L = (x, y) => x + (y - x) * k;
  out.zen.copy(a.zen).lerp(b.zen, k); out.hor.copy(a.hor).lerp(b.hor, k);
  out.sun.copy(a.sun).lerp(b.sun, k); out.fog.copy(a.fog).lerp(b.fog, k);
  out.sunI = L(a.sunI, b.sunI); out.den = L(a.den, b.den); out.exp = L(a.exp, b.exp);
  out.elev = L(a.elev, b.elev);
  // the sun climbs out of the south-east (over the river) and sets in the south-west
  const az = THREE.MathUtils.lerp(-0.75, 0.75, THREE.MathUtils.clamp((m - 360) / 780, 0, 1)) * Math.PI * 0.62;
  const e = THREE.MathUtils.degToRad(Math.max(out.elev, -4));
  out.dir.set(-Math.sin(az) * Math.cos(e), Math.sin(e), Math.cos(az) * Math.cos(e)).normalize();
  out.gold = THREE.MathUtils.clamp(1 - Math.abs(out.elev - 4) / 22, 0, 1) * (out.elev > -6 ? 1 : 0);
  out.night = THREE.MathUtils.clamp((-out.elev - 2) / 8, 0, 1);
  return out;
}

// ------------------------------------------------------------------------------------------- sky dome
export function skyDome() {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSun: { value: new THREE.Color() },
      uDir: { value: new THREE.Vector3(0, 1, 0) }, uNight: { value: 0 }, uSunI: { value: 1 }, uTime: { value: 0 },
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position = p.xyww; }',
    fragmentShader: `uniform vec3 uZen, uHor, uSun, uDir; uniform float uNight, uSunI, uTime; varying vec3 vDir;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); float a=h(vec3(i,0.)), b=h(vec3(i+vec2(1,0),0.)), c=h(vec3(i+vec2(0,1),0.)), d=h(vec3(i+1.,0.)); return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
      void main(){
        vec3 d = normalize(vDir);
        float y = max(d.y, -0.2);
        vec3 c = mix(uHor, uZen, pow(clamp(y, 0., 1.), 0.45));
        float s = max(dot(d, uDir), 0.);
        // the glow round the sun spreads along the horizon when it is low
        float low = 1. - clamp(uDir.y * 3., 0., 1.);
        c += uSun * (pow(s, 6.) * 0.55 + pow(s, 40.) * 0.6) * (0.4 + low * 0.8) * min(uSunI, 1.);
        c += uSun * pow(s, 1200.) * 30. * min(uSunI, 1.);              // the disc (bloom makes it shine)
        // soft streaky clouds lit from the sun's side
        vec2 q = d.xz / max(d.y + 0.12, 0.05) * 0.9 + vec2(uTime * 0.004, 0.);
        float cl = smoothstep(0.55, 0.85, n2(q * 1.3) * 0.65 + n2(q * 3.7) * 0.35) * smoothstep(0.0, 0.25, d.y);
        vec3 cc = mix(uHor * 1.05, uSun * 1.2 + 0.2, pow(s, 3.) * (1. - uNight));
        c = mix(c, cc, cl * 0.55 * (1. - uNight * 0.7));
        // stars
        vec3 sp = floor(d * 380.);
        float st = step(0.9965, h(sp)) * smoothstep(0.05, 0.3, d.y) * uNight;
        c += st * (0.6 + 0.4 * sin(uTime * 3. + h(sp) * 40.));
        // ground below the horizon fades to the haze
        c = mix(c, uHor * 0.85, (1. - smoothstep(-0.12, 0.0, d.y)));
        gl_FragColor = vec4(c, 1.);
      }`,
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(300, 48, 24), mat);
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  dome.userData.set = (p, t) => {
    const u = mat.uniforms;
    u.uZen.value.copy(p.zen); u.uHor.value.copy(p.hor); u.uSun.value.copy(p.sun);
    u.uDir.value.copy(p.dir); u.uNight.value = p.night; u.uSunI.value = p.sunI; u.uTime.value = t;
  };
  return dome;
}

// ------------------------------------------------------------------------------------------- soft puff texture
let soft = null;
export function softTexture() {
  if (soft) return soft;
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  // a few overlapping blobs so it reads as vapour, not a perfect disc
  for (let i = 0; i < 7; i++) {
    const x = 64 + Math.cos(i * 2.4) * 18 * (i % 3) / 2, y = 64 + Math.sin(i * 2.4) * 18 * (i % 3) / 2, r = 34 + (i % 3) * 10;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  }
  soft = new THREE.CanvasTexture(cv);
  soft.colorSpace = THREE.SRGBColorSpace;
  return soft;
}

// ------------------------------------------------------------------------------------------- river mist
/** Flat sheets of mist lying on the water, drifting; thick at dawn, gone by mid-morning. */
export function riverMist(scene, { z, y, width = 200 }) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  for (let i = 0; i < 70; i++) {
    const x = Math.random() * 256, yy = Math.random() * 256, r = 20 + Math.random() * 50;
    for (const [ox, oy] of [[0, 0], [256, 0], [-256, 0], [0, 256], [0, -256]]) {
      const gr = g.createRadialGradient(x + ox, yy + oy, 0, x + ox, yy + oy, r);
      gr.addColorStop(0, 'rgba(255,255,255,0.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(width / 30, 2);
  const sheets = [];
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(width, 40), new THREE.MeshBasicMaterial({
      map: tex.clone(), transparent: true, depthWrite: false, opacity: 0, fog: true, color: '#fff',
    }));
    m.material.map.repeat.set(width / (26 + i * 9), 2 + i * 0.5);
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, y + 0.25 + i * 0.45, z + 12 - i * 3);
    m.renderOrder = 2;
    scene.add(m); sheets.push(m);
  }
  return {
    update(dt, amount, color) {
      sheets.forEach((m, i) => {
        m.material.opacity = amount * (0.75 - i * 0.18);
        m.material.color.copy(color);
        m.material.map.offset.x += dt * (0.004 + i * 0.003);
        m.material.map.offset.y += dt * 0.0015 * (i % 2 ? 1 : -1);
        m.visible = amount > 0.01;
      });
    },
  };
}

// ------------------------------------------------------------------------------------------- chimney smoke
/** Thin columns of smoke from cooking fires, leaning with the breeze. */
export function smoke(scene, sources) {
  const tex = softTexture();
  const parts = [];
  for (const s of sources) {
    for (let i = 0; i < 9; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, color: '#ddd5cc', opacity: 0 }));
      sp.userData = { s, age: (i / 9) * 6 + Math.random() * 0.5, life: 6, seed: Math.random() * 10 };
      scene.add(sp); parts.push(sp);
    }
  }
  return {
    update(dt, t, amount, tint) {
      for (const p of parts) {
        const u = p.userData;
        u.age += dt; if (u.age > u.life) u.age -= u.life;
        const k = u.age / u.life;
        p.position.set(u.s.x + k * k * 2.6 + Math.sin(t * 0.7 + u.seed) * 0.25 * k, u.s.y + k * 5.5, u.s.z + k * 0.8);
        const sc = 0.5 + k * 2.6;
        p.scale.set(sc, sc, sc);
        p.material.opacity = amount * 0.42 * Math.sin(Math.PI * Math.min(1, k * 1.15)) * (1 - k * 0.4);
        p.material.color.copy(tint);
        p.visible = amount > 0.01;
      }
    },
  };
}

// ------------------------------------------------------------------------------------------- birds
/** A loose flock crossing the sky now and then, as dark flapping shapes. */
export function birds(scene) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0.1, 0, 0, -0.1, 0, 0, 0.15, 0, 0, -0.1, 0.5, 0, 0.1, 0, 0, 0.15], 3));
  const mat = new THREE.MeshBasicMaterial({ color: '#1d1712', side: THREE.DoubleSide, fog: false });
  const flock = new THREE.Group();
  const list = [];
  for (let i = 0; i < 9; i++) {
    const b = new THREE.Mesh(geo.clone(), mat);
    b.userData = { off: new THREE.Vector3((i % 3) * 2.2 - 2 + Math.random(), Math.random() * 1.5, Math.floor(i / 3) * 1.8 + Math.random()), ph: Math.random() * 6 };
    b.scale.setScalar(0.9 + Math.random() * 0.4);
    flock.add(b); list.push(b);
  }
  scene.add(flock);
  let clock = 0;
  return {
    update(dt, t, centre, show) {
      clock += dt;
      const lap = 70, k = (clock % lap) / lap;
      flock.visible = show && k < 0.55;
      if (!flock.visible) return;
      const a = k / 0.55;
      flock.position.set(centre.x - 90 + a * 180, 24 + Math.sin(a * 3) * 3, centre.z + 50 - a * 30);
      flock.rotation.y = Math.atan2(180, -30) - Math.PI / 2;
      for (const b of list) {
        const f = Math.sin(t * 9 + b.userData.ph) * 0.6;
        const p = b.geometry.attributes.position;
        p.setY(0, f); p.setY(4, f); p.needsUpdate = true;
        b.position.copy(b.userData.off);
      }
    },
  };
}
