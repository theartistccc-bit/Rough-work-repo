// The painting, drawn through one small shader: water shimmers, leaves move in the wind,
// and day and night paintings blend. A low-res mask says where: red = water, green = wind.
import Phaser from 'phaser';

const FRAG = `
precision mediump float;
uniform float time;
uniform vec2 resolution;
uniform sampler2D iChannel0;
uniform sampler2D iChannel1;
uniform sampler2D iChannel2;
uniform float uMix;
uniform float uWind;
varying vec2 fragCoord;

void main() {
  vec2 uv = fragCoord / resolution;
  uv.y = 1.0 - uv.y;
  vec4 m = texture2D(iChannel2, uv);
  float t = time;
  vec2 d = vec2(0.0);
  float w = m.r;
  // water: slow horizontal ripples, finer further down (closer to the eye)
  d.x += w * (sin(uv.y * 300.0 + t * 1.5) * 0.0006 + sin(uv.y * 120.0 - t * 0.7 + uv.x * 18.0) * 0.0005);
  d.y += w * sin(uv.x * 60.0 + t * 1.1 + uv.y * 180.0) * 0.0004;
  // wind: leaves sway in gusts
  float gust = 0.55 + 0.45 * sin(t * 0.33) * sin(t * 0.21 + 1.3);
  d.x += m.g * uWind * gust * sin(t * 1.3 + uv.y * 9.0 + uv.x * 5.0) * 0.0032;
  d.y += m.g * uWind * gust * cos(t * 1.1 + uv.x * 7.0) * 0.0012;
  vec2 st = clamp(uv + d, 0.001, 0.999);
  vec3 day = texture2D(iChannel0, st).rgb;
  vec3 night = texture2D(iChannel1, st).rgb;
  vec3 col = mix(day, night, uMix);
  // a soft travelling sheen where the water is already bright
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  float sheen = w * smoothstep(0.55, 0.95, l) * (0.5 + 0.5 * sin(uv.x * 9.0 - t * 0.35 + uv.y * 14.0));
  col += sheen * 0.05;
  gl_FragColor = vec4(col, 1.0);
}`;

const CLAMP = { wrapS: 'clamp_to_edge', wrapT: 'clamp_to_edge', repeat: false };
const MASK_SCALE = 0.25;

/** Paint the effect mask for a scene into a canvas texture. */
export function buildMask(scene, key, def, size) {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const w = Math.round(size.w * MASK_SCALE), h = Math.round(size.h * MASK_SCALE);
  const tex = scene.textures.createCanvas(key, w, h);
  const ctx = tex.getContext();
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'lighter';
  const fill = (poly, colour, blur) => {
    ctx.filter = `blur(${blur}px)`;
    ctx.fillStyle = colour;
    ctx.beginPath();
    poly.forEach(([x, y], i) => (i ? ctx.lineTo(x * MASK_SCALE, y * MASK_SCALE) : ctx.moveTo(x * MASK_SCALE, y * MASK_SCALE)));
    ctx.closePath();
    ctx.fill();
  };
  for (const poly of def.effects?.water ?? []) fill(poly, 'rgb(255,0,0)', 3);
  for (const s of def.effects?.sway ?? []) fill(s.poly, `rgb(0,${Math.round(255 * Math.min(1, s.amp))},0)`, 6);
  ctx.filter = 'none';
  tex.refresh();
  return key;
}

/** A painting with life in it. Falls back to a plain image without WebGL. */
export function addPainting(scene, { day, night, maskKey, size }) {
  if (scene.game.renderer.type !== Phaser.WEBGL) {
    const img = scene.add.image(0, 0, day).setOrigin(0).setDisplaySize(size.w, size.h);
    const nightImg = night ? scene.add.image(0, 0, night).setOrigin(0).setDisplaySize(size.w, size.h).setAlpha(0) : null;
    return {
      obj: img,
      setMix: (v) => nightImg?.setAlpha(v),
      setWind: () => {},
      destroy: () => { img.destroy(); nightImg?.destroy(); },
    };
  }
  const base = new Phaser.Display.BaseShader(`painting_${Math.random()}`, FRAG, undefined, {
    uMix: { type: '1f', value: 0 },
    uWind: { type: '1f', value: 1 },
  });
  const sh = scene.add.shader(base, 0, 0, size.w, size.h).setOrigin(0);
  sh.setSampler2D('iChannel0', day, 0, CLAMP);
  sh.setSampler2D('iChannel1', night ?? day, 1, CLAMP);
  sh.setSampler2D('iChannel2', maskKey, 2, CLAMP);
  return {
    obj: sh,
    setMix: (v) => sh.setUniform('uMix.value', v),
    setWind: (v) => sh.setUniform('uWind.value', v),
    destroy: () => sh.destroy(),
  };
}
