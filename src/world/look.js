// The look of the 3D village: real photo-scanned surfaces (Poly Haven, CC0) laid on the Blender village,
// a real sky (an HDR photo that also lights the scene), and a finishing pass (ambient occlusion, a little
// bloom, a warm grade and a vignette). Everything here sits on top of the village as built in Blender, so the
// village can be rebuilt without touching this file. Textures are mapped by world position (triplanar), so
// a wall, a roof or a jetty plank gets real-world-sized texture whatever its UVs.
import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const TEX = 'world/tex/';
const tl = new THREE.TextureLoader();
const cache = {};
function tex(name, srgb) {
  if (cache[name]) return cache[name];
  const t = tl.load(TEX + name + '.jpg');
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return (cache[name] = t);
}
const set = (id) => ({ map: tex(`${id}_Diffuse`, true), nrm: tex(`${id}_nor_gl`), rgh: tex(`${id}_Rough`) });

// the horizon colour of the sky photo, so fog melts distant things into it
export const HAZE = new THREE.Color('#b9b9bd');

// ------------------------------------------------------------------------------------------- triplanar
const VERT_HEAD = 'varying vec3 vWPos; varying vec3 vWNrm;\n';
const VERT_BODY = `#include <project_vertex>
  vWPos = (modelMatrix * vec4(transformed, 1.)).xyz;
  vWNrm = normalize(mat3(modelMatrix) * objectNormal);`;
const NOISE = `
float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash2(i), hash2(i+vec2(1,0)), f.x), mix(hash2(i+vec2(0,1)), hash2(i+vec2(1,1)), f.x), f.y); }
// Golus' whiteout blend: three tangent-space normals onto one world normal
vec3 triN(vec3 tx, vec3 ty, vec3 tz, vec3 n, vec3 w){
  tx = vec3(tx.xy + n.zy, abs(tx.z) * n.x); ty = vec3(ty.xy + n.xz, abs(ty.z) * n.y); tz = vec3(tz.xy + n.xy, abs(tz.z) * n.z);
  return normalize(tx.zyx * w.x + ty.xzy * w.y + tz.xyz * w.z); }
`;
const NRM_APPLY = `#include <normal_fragment_maps>
  normal = normalize((viewMatrix * vec4(wN, 0.)).xyz);`;

// walls, roofs, wood, bark: one texture set, three projections blended by the surface direction
function triplanar(mat, s, scale, strength = 1) {
  mat.map = null; mat.normalMap = null; mat.roughnessMap = null;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { tMap: { value: s.map }, tNrm: { value: s.nrm }, tRgh: { value: s.rgh }, uScale: { value: 1 / scale }, uNStr: { value: strength } });
    sh.vertexShader = VERT_HEAD + sh.vertexShader.replace('#include <project_vertex>', VERT_BODY);
    sh.fragmentShader = VERT_HEAD + 'uniform sampler2D tMap, tNrm, tRgh; uniform float uScale, uNStr;\n' + NOISE + sh.fragmentShader
      .replace('#include <map_fragment>', `
  vec3 tn = normalize(vWNrm), tw = pow(abs(tn), vec3(4.)); tw /= tw.x + tw.y + tw.z;
  vec3 tp = vWPos * uScale;
  vec4 cx = texture2D(tMap, tp.zy), cy = texture2D(tMap, tp.xz), cz = texture2D(tMap, tp.xy);
  diffuseColor.rgb *= (cx * tw.x + cy * tw.y + cz * tw.z).rgb * (0.85 + 0.3 * vnoise(vWPos.xz * 0.35));`)
      .replace('#include <roughnessmap_fragment>', `
  float roughnessFactor = roughness * (texture2D(tRgh, tp.zy).r * tw.x + texture2D(tRgh, tp.xz).r * tw.y + texture2D(tRgh, tp.xy).r * tw.z);`)
      .replace('#include <normal_fragment_maps>', `
  vec3 tS = vec3(uNStr, uNStr, 1.);
  vec3 wN = triN((texture2D(tNrm, tp.zy).xyz * 2. - 1.) * tS, (texture2D(tNrm, tp.xz).xyz * 2. - 1.) * tS, (texture2D(tNrm, tp.xy).xyz * 2. - 1.) * tS, tn, tw);
  ${NRM_APPLY}`);
  };
  mat.customProgramCacheKey = () => 'tri';
  mat.needsUpdate = true;
}

// the ground: the Blender vertex colours say where earth, path, sand, grass and creek mud are; each gets its
// own real surface, with a noisy edge so the zones don't follow the mesh grid.
// Colour and bumps only, ten textures: with the shadow map and the sky that is twelve, under the sixteen
// a phone's graphics chip allows in one shader (roughness is a fixed value per surface instead).
function groundSplat(mat) {
  const L = ['red_laterite_soil_stones', 'red_dirt_mud_01', 'mud_forest', 'damp_sand', 'sparse_grass'].map(set);
  const S = [3.2, 2.6, 2.5, 3, 2.2]; // metres per tile
  const R = [0.95, 0.9, 0.72, 0.85, 0.95]; // roughness: earth, path, wet creek mud, sand, grass
  mat.vertexColors = true;
  mat.color.set('#ffffff');
  mat.onBeforeCompile = (sh) => {
    L.forEach((s, i) => Object.assign(sh.uniforms, { [`gM${i}`]: { value: s.map }, [`gN${i}`]: { value: s.nrm } }));
    sh.vertexShader = VERT_HEAD + sh.vertexShader.replace('#include <project_vertex>', VERT_BODY);
    const decl = L.map((_, i) => `uniform sampler2D gM${i}, gN${i};`).join('\n');
    const samp = L.map((_, i) => `
  vec2 u${i} = vWPos.xz / ${S[i].toFixed(2)};
  vec3 m${i} = texture2D(gM${i}, u${i}).rgb; vec3 n${i} = texture2D(gN${i}, u${i}).xyz * 2. - 1.; float r${i} = ${R[i].toFixed(2)};`).join('');
    const mix = (k, wv) => `
  gc = mix(gc, m${k}, ${wv}); gn = mix(gn, n${k}, ${wv}); gr = mix(gr, r${k}, ${wv});`;
    sh.fragmentShader = VERT_HEAD + decl + NOISE + sh.fragmentShader
      .replace('#include <map_fragment>', `
  float nz = vnoise(vWPos.xz * 0.9) * 0.6 + vnoise(vWPos.xz * 3.1) * 0.4 - 0.5;
  vec3 c = vColor.rgb + nz * 0.05;
  float wS = smoothstep(0.27, 0.38, c.g) * (1. - smoothstep(0.0, 0.06, c.g - c.r * 0.8));
  float wP = (1. - smoothstep(0.19, 0.255, c.r));
  float wB = (1. - smoothstep(0.12, 0.16, c.r));
  // rainforest: everything not path, beach or creek mud is green, with a few bare, swept patches
  float patchy = vnoise(vWPos.xz * 0.11) * 0.65 + vnoise(vWPos.xz * 0.43) * 0.35;
  float wG = (1. - max(max(wP, wS), wB)) * (1. - (1. - smoothstep(0.2, 0.34, patchy)) * 0.85);
  wP *= 1. - wG; wS *= 1. - wG; wB *= 1. - wG;
  ${samp}
  m4 *= vec3(0.62, 1.12, 0.5);   // deep, wet green
  m0 *= vec3(0.72, 0.62, 0.55);  // earth: dark and damp, not desert red
  m1 *= vec3(0.85, 0.72, 0.6);
  vec3 gc = m0, gn = n0; float gr = r0;
  ${mix(1, 'wP')}${mix(2, 'wB')}${mix(3, 'wS')}${mix(4, 'wG')}
  // big soft patches of light and dark so the tiling never reads
  gc *= 0.82 + 0.36 * vnoise(vWPos.xz * 0.08) ;
  diffuseColor.rgb *= gc;`)
      .replace('#include <color_fragment>', '')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * gr;')
      .replace('#include <normal_fragment_maps>', `
  vec3 wN = normalize(vec3(gn.x, abs(gn.z), gn.y) + vec3(normalize(vWNrm).x, 0., normalize(vWNrm).z));
  ${NRM_APPLY}`);
  };
  mat.customProgramCacheKey = () => 'ground';
  mat.needsUpdate = true;
}

// which real surface goes on which Blender material, and the tint that brings it to Calabar's colours
const LOOK = {
  mud: ['clay_plaster', 1.6, '#e0a27a'],
  mud_dark: ['clay_plaster', 1.6, '#8a5a40'],
  thatch: ['thatch_roof_angled', 1.4, '#f2e2c4'],
  thatch_dark: ['thatch_roof_angled', 1.4, '#9c8466'],
  wood: ['brown_planks_04', 1.8, '#c9b6a2'],
  wood_dark: ['brown_planks_04', 1.8, '#6e5a4a'],
  door: ['brown_planks_04', 1.2, '#4a3628'],
  trunk: ['bark_brown_01', 1.1, '#c8b8a8'],
  clay: ['clay_plaster', 0.8, '#d98a62'],
  stone: ['red_laterite_soil_stones', 1.2, '#9a9590'],
  iron: ['rusty_corrugated_iron', 2.2, '#d8cfc8'],
  bamboo: ['bamboo_wall', 1.3, '#e8d2ae'],
  clay_pot: ['clay_plaster', 0.6, '#b8643c'],
};

export function dressVillage(root) {
  const done = new Map();
  const iron = new THREE.MeshStandardMaterial({ name: 'iron', metalness: 0.35, roughness: 1 });
  root.traverse((o) => {
    if (!o.isMesh) return;
    let m = o.material;
    // the two cement houses get zinc roofs, as most of the village's newer houses have
    let top = o; while (top.parent && top.parent !== root) top = top.parent;
    if (m.name === 'thatch' && /^house/.test(top.name)) m = o.material = iron;
    if (done.has(m)) return;
    done.set(m, true);
    if (m.name === 'ground_white') { m.roughness = 1; groundSplat(m); return; }
    // leaves have no photo texture yet: just stop them glowing (darker, a waxy sheen like real palm and banana leaves)
    if (/frond|banana_leaf|^grass$/.test(m.name)) { m.color.multiplyScalar(0.7); m.roughness = 0.5; return; }
    const look = LOOK[m.name];
    if (!look) return;
    m.color.set(look[2]);
    m.roughness = 1;
    triplanar(m, set(look[0]), look[1], m.name === 'iron' ? 1 : 1.3);
  });
}

// ------------------------------------------------------------------------------------------- sky
export function loadSky(renderer, scene) {
  return new Promise((res) => {
    new HDRLoader().load(TEX + 'sky.hdr', (hdr) => {
      hdr.mapping = THREE.EquirectangularReflectionMapping;
      const pm = new THREE.PMREMGenerator(renderer);
      scene.environment = pm.fromEquirectangular(hdr).texture;
      pm.dispose();
      scene.background = hdr;
      scene.backgroundIntensity = 0.9;
      scene.environmentIntensity = 0.75;
      res(hdr);
    }, undefined, () => res(null));
  });
}

// ------------------------------------------------------------------------------------------- water
export function creekMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: '#23301f', roughness: 0.06, metalness: 0, transparent: true, opacity: 0.93, envMapIntensity: 1.2 });
  m.userData.time = { value: 0 };
  // the sky it reflects, set each frame from the atmosphere's palette
  m.userData.sky = { uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSun: { value: new THREE.Color() }, uDir: { value: new THREE.Vector3(0, 1, 0) }, uSunI: { value: 1 } };
  m.envMapIntensity = 0.15;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = m.userData.time;
    Object.assign(sh.uniforms, m.userData.sky);
    sh.vertexShader = VERT_HEAD + sh.vertexShader.replace('#include <project_vertex>', VERT_BODY);
    sh.fragmentShader = VERT_HEAD + NOISE + 'uniform float uTime; uniform vec3 uZen, uHor, uSun, uDir; uniform float uSunI;\nvec3 gWN;\n' + sh.fragmentShader.replace('#include <fog_fragment>', `
  {
    vec3 V = normalize(vWPos - cameraPosition);
    vec3 R = reflect(V, gWN);
    R.y = abs(R.y);
    vec3 sky = mix(uHor, uZen, pow(clamp(R.y, 0., 1.), 0.45));
    float s = max(dot(R, uDir), 0.);
    float low = 1. - clamp(uDir.y * 3., 0., 1.);
    sky += uSun * (pow(s, 8.) * 0.5 * (0.4 + low)) * min(uSunI, 1.);
    sky += uSun * pow(s, 600.) * 14. * min(uSunI, 1.);        // the sun's glitter path
    float fres = 0.04 + 0.96 * pow(1. - max(dot(-V, gWN), 0.), 5.);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, sky * 0.78, clamp(0.12 + fres * 0.8, 0., 0.85));
  }
  #include <fog_fragment>`).replace('#include <normal_fragment_maps>', `
  vec2 q = vWPos.xz;
  // ripples from several directions so they never line up into a grid
  vec2 g = vec2(0.);
  for (int i = 0; i < 5; i++) {
    float a = float(i) * 2.399 + 0.3, f = 1.3 + float(i) * 1.15;
    vec2 d = vec2(cos(a), sin(a));
    float w = dot(q, d) * f + uTime * (1.2 + float(i) * 0.35) + vnoise(q * 0.35 + float(i)) * 3.;
    g += d * cos(w) * (0.045 / (1. + float(i) * 0.6));
  }
  vec3 wN = normalize(normalize(vWNrm) + vec3(g.x, 0., g.y));
  gWN = wN;
  ${NRM_APPLY}`);
  };
  return m;
}

// ------------------------------------------------------------------------------------------- finishing pass
const GRADE = {
  uniforms: { tDiffuse: { value: null }, uAspect: { value: 1 }, uWarm: { value: 0 }, uNight: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uAspect, uWarm, uNight; varying vec2 vUv;
  void main(){
    vec3 c = texture2D(tDiffuse, vUv).rgb;
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(l), c, 1.18 + uWarm * 0.12 - uNight * 0.25);              // richer colour, like the paintings
    // split tone: warm light, cool-brown shadows; stronger at golden hour
    vec3 hiT = mix(vec3(1.04, 1.0, 0.93), vec3(1.10, 0.98, 0.82), uWarm);
    vec3 shT = mix(vec3(0.96, 0.98, 1.03), vec3(0.92, 0.9, 1.0), uWarm);
    c *= mix(shT, hiT, smoothstep(0.05, 0.7, l));
    c = mix(c, c * vec3(0.85, 0.92, 1.15), uNight * 0.5);                    // moonlight blue
    c = mix(c, c * c * (3. - 2. * c), 0.32);                                // filmic S-curve, deeper contrast
    c += vec3(0.018, 0.01, 0.0) * (1. - l);                                  // warm, lifted blacks
    vec2 d = (vUv - 0.5) * vec2(uAspect, 1.);
    c *= 1. - 0.32 * smoothstep(0.3, 1.0, length(d));                         // vignette
    gl_FragColor = vec4(clamp(c, 0., 1.), 1.);
  }`,
};

export function finishing(renderer, scene, camera, { ao = true } = {}) {
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  let gtao = null;
  if (ao) {
    gtao = new GTAOPass(scene, camera, 1, 1);
    gtao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.4, thickness: 1, scale: 1.1, samples: 12 });
    gtao.blendIntensity = 0.85;
    composer.addPass(gtao);
  }
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.32, 0.65, 0.85);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(GRADE);
  composer.addPass(grade);
  return {
    render: () => composer.render(),
    mood(warm, night) { grade.uniforms.uWarm.value = warm; grade.uniforms.uNight.value = night; bloom.strength = 0.3 + warm * 0.25; },
    setSize(w, h) {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(w, h);
      grade.uniforms.uAspect.value = w / h;
    },
  };
}

// ------------------------------------------------------------------------------------------- phone safety
// Some phone graphics chips draw every lit surface black with one of the lighting features (most often the
// sky-photo lighting, sometimes shadows), while unlit things still show. Before play we light a small white
// card off screen with the real settings, read its colour back, and switch features off until it shows.
function litCardBrightness(renderer, scene) {
  const s = new THREE.Scene();
  s.environment = scene.environment;
  s.environmentIntensity = 0.75;
  s.fog = scene.fog;
  const card = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 }));
  card.receiveShadow = true;
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(0.3, 0.4, 1);
  sun.castShadow = renderer.shadowMap.enabled;
  s.add(card, sun, new THREE.HemisphereLight(0xffffff, 0x444444, 0.4));
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  cam.position.z = 2;
  const rt = new THREE.WebGLRenderTarget(4, 4);
  const px = new Uint8Array(4 * 4 * 4);
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 1);
  renderer.clear();
  renderer.render(s, cam);
  renderer.readRenderTargetPixels(rt, 0, 0, 4, 4, px);
  renderer.setRenderTarget(before);
  rt.dispose(); card.geometry.dispose(); card.material.dispose(); sun.dispose();
  let sum = 0;
  for (let i = 0; i < px.length; i += 4) sum += px[i] + px[i + 1] + px[i + 2];
  return sum / (16 * 3 * 255);
}

/** Returns what it had to switch off, e.g. ['sky lighting'], for the ?diag readout. */
export function safeLighting(renderer, scene) {
  const off = [];
  const ok = () => litCardBrightness(renderer, scene) > 0.15;
  const report = { first: 0 };
  try {
    report.first = litCardBrightness(renderer, scene);
    if (report.first > 0.15) return { off, report };
    if (scene.environment) { scene.environment = null; off.push('sky lighting'); if (ok()) return { off, report }; }
    if (renderer.shadowMap.enabled) { renderer.shadowMap.enabled = false; off.push('shadows'); if (ok()) return { off, report }; }
    off.push('still dark');
  } catch (e) {
    off.push('test failed: ' + e.message);
  }
  return { off, report };
}

/** A small on-screen readout of the device's graphics, for screenshots from phones (world.html?diag). */
export function diagnostics(renderer, extra = {}) {
  const gl = renderer.getContext();
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const caps = renderer.capabilities;
  const has = (n) => (gl.getExtension(n) ? 'yes' : 'no');
  const lines = [
    `GPU: ${dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)}`,
    `WebGL2: ${caps.isWebGL2 !== false}, precision: ${caps.precision}, textures/shader: ${caps.maxTextures}`,
    `float colour: ${has('EXT_color_buffer_float')}, half-float colour: ${has('EXT_color_buffer_half_float')}, float filter: ${has('OES_texture_float_linear')}`,
    ...Object.entries(extra).map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`),
  ];
  const el = document.createElement('pre');
  el.style.cssText = 'position:fixed;left:8px;right:8px;top:40%;z-index:50;margin:0;padding:10px;background:rgba(0,0,0,.8);color:#9f9;font:12px/1.4 monospace;white-space:pre-wrap;pointer-events:none';
  el.textContent = lines.join('\n');
  document.body.append(el);
}
