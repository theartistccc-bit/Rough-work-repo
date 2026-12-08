// Walk frames for a person, made once per sprite and kept as a texture, so walking costs nothing per
// frame but a frame change. A drawn strip wins: if assets/manifest.json "painted" has <sprite>_walk
// (or <sprite>_walk_<frames>), frames side by side in one row, it is used as it is. Otherwise the
// still picture is cut at the knees (src/art/rig.js) and each pose of the stride is painted into a strip.
import { findLegs, walkPose, strideOf, settlePhases } from '../art/rig.js';

/** Frame counts of drawn strips, from their names (null: work it out from the picture's shape). */
export const STRIPS = {};

/** How many frames a strip has: from its name, or from its shape (frameAspect = width/height of one frame). */
export function stripFrames(scene, key, frameAspect) {
  if (!scene.textures.exists(key)) return 0;
  if (STRIPS[key]) return STRIPS[key];
  const src = scene.textures.get(key).getSourceImage();
  return Math.max(1, Math.round(src.width / (src.height * frameAspect)));
}

/** Manifest entries for a sprite's drawn walk strip: { url, frames } or null. */
export function drawnStripFor(manifest, sprite) {
  for (const [k, url] of Object.entries(manifest.painted ?? {})) {
    const m = k.match(/^(.+)_walk(?:_(\d+))?$/);
    if (m && m[1] === sprite) return { url, frames: m[2] ? Number(m[2]) : null };
  }
  return null;
}

const MAX_TEX = 2048; // safe texture size on cheap phones
const NO_LEGS = new Set(); // pictures already found to have no separate legs (don't read them again)

/**
 * The walk for a sprite: { tex, frames, stride (fraction of height), texScale, settle } or null if
 * this picture can't be rigged (no two separate legs, e.g. a long dress): then he just bobs.
 */
export function makeWalk(scene, key, cfg) {
  const T = scene.textures;
  const baked = `${key}__walk`;
  for (const k of [`${key}_walk`, baked]) if (T.exists(k) && T.get(k).customData.walk) return T.get(k).customData.walk;
  if (!T.exists(key) || NO_LEGS.has(key)) return null;
  const src = T.get(key).getSourceImage();
  const w = src.width, h = src.height;

  // a drawn strip always wins
  const drawnKey = `${key}_walk`;
  if (T.exists(drawnKey)) {
    const tex = T.get(drawnKey);
    const img = tex.getSourceImage();
    const n = stripFrames(scene, drawnKey, w / h);
    const fw = img.width / n;
    for (let i = 0; i < n; i++) if (!tex.has(i)) tex.add(i, 0, i * fw, 0, fw, img.height);
    const info = { tex: drawnKey, frames: n, stride: cfg.drawnStride, texScale: h / img.height, settle: [0, Math.PI], drawn: true };
    tex.customData.walk = info;
    return info;
  }

  // read the picture once to find the legs
  const probe = document.createElement('canvas');
  probe.width = w; probe.height = h;
  const pctx = probe.getContext('2d', { willReadFrequently: true });
  pctx.drawImage(src, 0, 0);
  const px = pctx.getImageData(0, 0, w, h).data;
  const solid = (x, y) => px[(y * w + x) * 4 + 3] > 40;
  const legs = findLegs(solid, w, h);
  if (!legs) { NO_LEGS.add(key); return null; }
  // cut exactly where the legs come apart: the pieces hold only legs (no cloth swinging with them)
  const legTop = legs.sep;
  const { split } = legs;
  // centre of each leg just below the cut: the knee each shin swings from
  const row = Math.min(h - 1, legTop + Math.round((h - legTop) * 0.25));
  const centre = (x0, x1) => {
    let sum = 0, n = 0;
    for (let x = x0; x < x1; x++) if (solid(x, row)) { sum += x; n += 1; }
    return n ? sum / n : (x0 + x1) / 2;
  };
  const pieces = [
    { x0: 0, x1: split, pivot: centre(0, split) },
    { x0: split, x1: w, pivot: centre(split, w) },
  ];
  // the cloth just above the cut: knees stay under it (the thigh is hidden there anyway)
  const hemRow = Math.max(0, legTop - Math.round(h * 0.01));
  let hemA = 0, hemB = w - 1;
  for (let x = Math.round(w / 2); x >= 0 && solid(x, hemRow); x--) hemA = x;
  for (let x = Math.round(w / 2); x < w && solid(x, hemRow); x++) hemB = x;
  const rig = { ...cfg, knee: legTop / h };
  const shinLen = h - legTop;
  const n = cfg.frames;

  // frame layout: wide enough for a foot reaching ahead or behind, scaled down to a phone-sized bake
  const k = Math.min(1, cfg.bakeHeight / h);
  const pad = Math.ceil(h * (cfg.reach + 0.1));
  const fw = Math.ceil((w + 2 * pad) * k), fh = Math.ceil(h * k);
  const cols = Math.max(1, Math.floor(MAX_TEX / fw));
  const rows = Math.ceil(n / cols);
  const tex = T.createCanvas(baked, Math.min(n, cols) * fw, rows * fh);
  const ctx = tex.getContext();
  const overlap = Math.round(h * 0.015);
  const rad = Math.PI / 180;

  for (let i = 0; i < n; i++) {
    const pose = walkPose((i / n) * Math.PI * 2, rig);
    const cx = (i % cols) * fw, cy = Math.floor(i / cols) * fh;
    ctx.setTransform(k, 0, 0, k, cx, cy);
    // legs first (behind the body); the far one (smaller lateral x in the picture) first
    pose.legs.forEach((leg, li) => {
      const p = pieces[li];
      const lateral = (p.pivot - w / 2) * cfg.narrow;
      const pw = p.x1 - p.x0;
      // knee: where the leg model puts it, kept under the cloth
      const lo = hemA + pw * 0.35 - w / 2, hi = hemB - pw * 0.35 - w / 2;
      const kxImg = Math.max(lo, Math.min(hi, lateral + leg.knee[0] * h));
      const kx = pad + w / 2 + kxImg;
      const ky = leg.knee[1] * h;
      // the shin runs from the knee to the foot the model planted (so the feet never slide)
      const fx = pad + w / 2 + lateral + leg.foot[0] * h, fy = leg.foot[1] * h;
      const ang = Math.atan2(fx - kx, fy - ky);
      const stretch = Math.max(0.85, Math.min(1.12, Math.hypot(fx - kx, fy - ky) / shinLen));
      ctx.save();
      ctx.translate(kx, ky);
      ctx.rotate(-ang); // + angle = foot forward (+x)
      ctx.scale(1, stretch);
      ctx.drawImage(src, p.x0, legTop, pw, shinLen, p.x0 - p.pivot, 0, pw, shinLen);
      ctx.restore();
    });
    // the body rides on the hip: it dips and rises with each step and leans a little forward
    ctx.save();
    ctx.translate(pad + w / 2, pose.hipY * h);
    ctx.rotate((pose.lean + pose.sway) * rad);
    ctx.translate(-w / 2, -cfg.hip * h);
    ctx.drawImage(src, 0, 0, w, legTop + overlap, 0, 0, w, legTop + overlap);
    ctx.restore();
    tex.add(i, 0, cx, cy, fw, fh);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  tex.refresh();
  const info = { tex: baked, frames: n, stride: strideOf(cfg), texScale: 1 / k, settle: settlePhases(cfg), drawn: false };
  tex.customData.walk = info;
  return info;
}
