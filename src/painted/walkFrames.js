// Walk frames for a person, made once per sprite and kept as textures, so walking costs nothing per
// frame but a frame change. A drawn strip wins: if assets/manifest.json "painted" has <sprite>_walk
// (or <sprite>_walk_<frames>), frames side by side in one row, it is used as it is. Otherwise the
// still picture is cut into pieces (src/art/segment.js) and every pose of the stride (src/art/rig.js)
// is painted from them, for three views: walking across the screen, toward the camera, away from it.
import { buildGait, poseAt, passingPhases } from '../art/rig.js';
import { segment } from '../art/segment.js';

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
const TAU = Math.PI * 2;
const CACHE = new Map();

/** Draw piece `img` so that its rest segment P0->Q0 lands on P->Q (turned, and stretched along it). */
function drawSeg(ctx, img, P0, Q0, P, Q) {
  const a0 = Math.atan2(Q0[0] - P0[0], Q0[1] - P0[1]);
  const a = Math.atan2(Q[0] - P[0], Q[1] - P[1]);
  const r = Math.hypot(Q[0] - P[0], Q[1] - P[1]) / Math.hypot(Q0[0] - P0[0], Q0[1] - P0[1]);
  ctx.save();
  ctx.translate(P[0], P[1]);
  ctx.rotate(-a);
  ctx.scale(1, r);
  ctx.rotate(a0);
  ctx.translate(-P0[0], -P0[1]);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}

/** Where everything goes in the picture for one pose seen from one view ([cx, cy]: how a step
 * forward shows on screen). Pure; also used to size the frames and by the tests. */
export function layout(m, pose, view) {
  const { rig } = m;
  const [cx, cy] = view;
  const P = (x, y) => [x * cx, y + x * cy];
  const C = [rig.width / 2, rig.hipY];
  const lean = pose.lean * cx;
  const torso = (p) => {
    const vx = p[0] - C[0], vy = p[1] - C[1];
    const c = Math.cos(lean), s = Math.sin(lean);
    return [C[0] + vx * c - vy * s, C[1] + vx * s + vy * c + pose.drop];
  };
  const legs = rig.legs.map((L, i) => {
    const pl = pose.legs[i];
    // q: a point of the posed leg, from the hip; rest: the same point in the still picture
    const at = (rest, q, restQ) => { const d = P(q[0] - restQ[0], q[1] - restQ[1]); return [rest[0] + d[0], rest[1] + d[1]]; };
    const hy0 = L.hipY ?? rig.hipY, T = L.knee[1] - hy0, A = L.ankle[1] - hy0;
    const footTurn = -pl.pitch * cx * (L.footSide ?? 1);
    // seen three-quarter, the legs' sideways gap would add to the stride: draw them closer while walking
    const mid = (rig.legs[0].knee[0] + rig.legs[1].knee[0]) / 2;
    const narrow = (mid - L.knee[0]) * (1 - (m.walk.legNarrow ?? 1)) * Math.abs(cx) * (pose.amp ?? 1);
    const ankle0 = at(L.ankle, pl.ankle, [0, A]);
    const ankle = [ankle0[0] + narrow, ankle0[1]];
    const rot = (p) => {
      const vx = p[0] - L.ankle[0], vy = p[1] - L.ankle[1];
      const c = Math.cos(footTurn), s = Math.sin(footTurn);
      return [ankle[0] + vx * c - vy * s, ankle[1] + vx * s + vy * c];
    };
    return {
      knee: ((k) => [k[0] + narrow, k[1]])(at(L.knee, pl.knee, [0, T])), ankle, heel: rot(L.heel), toe: rot(L.toe),
      footTurn, turn: pl.turn * cx, dip: pl.dip,
      ground: L.ground + pl.ankle[0] * cy, // the ground under this foot, on screen
    };
  });
  const arms = (rig.arms ?? []).map((A, i) => {
    const pa = pose.arms[i];
    const s = torso(A.shoulder);
    s[0] += pa.turn * cx;
    const u0 = [A.elbow[0] - A.shoulder[0], A.elbow[1] - A.shoulder[1]];
    const f0 = [A.wrist[0] - A.elbow[0], A.wrist[1] - A.elbow[1]];
    const L1 = Math.hypot(...u0), L2 = Math.hypot(...f0);
    const d1 = P(L1 * Math.sin(pa.th), L1 * Math.cos(pa.th) - L1);
    const e = [s[0] + u0[0] + d1[0], s[1] + u0[1] + d1[1]];
    const a2 = pa.th + pa.flex;
    const d2 = P(L2 * Math.sin(a2), L2 * Math.cos(a2) - L2);
    return { shoulder: s, elbow: e, wrist: [e[0] + f0[0] + d2[0], e[1] + f0[1] + d2[1]] };
  });
  return { lean, drop: pose.drop, C, legs, arms };
}

function bakeView(scene, texKey, m, pieces, poses, view, cfg) {
  const { rig } = m;
  const w = rig.width, h = rig.height;
  const k = Math.min(1, cfg.bakeHeight / h);
  const lays = poses.map((p) => layout(m, p, view));
  // frame size: room for every foot, hand and the leaning body, centred on the still so it can swap
  let minX = 0, maxX = w, minY = 0, maxY = h;
  for (const l of lays) {
    for (const g of l.legs) for (const p of [g.knee, g.ankle, g.heel, g.toe]) {
      minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
      minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
    }
    for (const a of l.arms) for (const p of [a.elbow, a.wrist]) {
      minX = Math.min(minX, p[0] - 0.04 * h); maxX = Math.max(maxX, p[0] + 0.04 * h);
      maxY = Math.max(maxY, p[1] + 0.07 * h);
    }
    const sh = Math.abs(Math.sin(l.lean)) * rig.hipY;
    minX = Math.min(minX, -sh); maxX = Math.max(maxX, w + sh);
  }
  const pad = 0.03 * h;
  const half = Math.max(w / 2 - minX, maxX - w / 2) + pad;
  const top = minY - pad, bottom = Math.max(maxY, h) + pad;
  const fw = Math.ceil(2 * half * k), fh = Math.ceil((bottom - top) * k);
  const cols = Math.max(1, Math.floor(MAX_TEX / fw));
  const rows = Math.ceil(poses.length / cols);
  const tex = scene.textures.createCanvas(texKey, Math.min(poses.length, cols) * fw, rows * fh);
  const ctx = tex.getContext();
  ctx.imageSmoothingQuality = 'high';
  const ox = half - w / 2, oy = -top;

  lays.forEach((l, i) => {
    const fx = (i % cols) * fw, fy = Math.floor(i / cols) * fh;
    ctx.setTransform(k, 0, 0, k, fx + ox * k, fy + oy * k);
    const arm = (j) => {
      const A = rig.arms[j], a = l.arms[j];
      drawSeg(ctx, pieces['fore' + j], A.elbow, A.wrist, a.elbow, a.wrist);
      drawSeg(ctx, pieces['upper' + j], A.shoulder, A.elbow, a.shoulder, a.elbow);
    };
    // a soft contact shadow under each foot, fading as it lifts: it shows where the ground is
    for (const g of l.legs) {
      const lift = g.ground - Math.max(g.heel[1], g.toe[1]);
      const a = (cfg.footShadow ?? 0.35) * Math.max(0, 1 - lift / (0.04 * h));
      if (a <= 0.01) continue;
      const fx = (g.heel[0] + g.toe[0]) / 2, len = Math.max(0.06 * h, Math.abs(g.toe[0] - g.heel[0]) * 1.3);
      ctx.save();
      ctx.translate(fx, g.ground);
      ctx.scale(len / 2, 0.012 * h);
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      grad.addColorStop(0, `rgba(25,15,8,${a})`);
      grad.addColorStop(1, 'rgba(25,15,8,0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    (rig.arms ?? []).forEach((A, j) => { if (!A.front) arm(j); });
    // legs, the far one first: foot, then the shin over its ankle
    for (const j of rig.legOrder ?? [1, 0]) {
      const L = rig.legs[j], g = l.legs[j];
      ctx.save();
      ctx.translate(g.ankle[0], g.ankle[1]);
      ctx.rotate(g.footTurn);
      ctx.translate(-L.ankle[0], -L.ankle[1]);
      ctx.drawImage(pieces['foot' + j], 0, 0);
      ctx.restore();
      drawSeg(ctx, pieces['shin' + j], L.knee, L.ankle, g.knee, g.ankle);
    }
    // the wrapper follows the thighs: each half leans with its knee, more towards the hem
    const shift = (j, y) => {
      const L = rig.legs[j], g = l.legs[j];
      const t = Math.max(0, Math.min(1.15, (y - rig.hipY) / (L.knee[1] - rig.hipY)));
      return [t * ((g.knee[0] - L.knee[0]) * cfg.clothFollow + g.turn), l.drop + t * ((g.knee[1] - l.drop - L.knee[1]) * cfg.clothFollow + g.dip)];
    };
    const band = cfg.clothBand * w;
    // drawn in strips of ROWS rows (each a row taller, so neighbours overlap and no line opens)
    const ROWS = 2;
    for (let y = rig.hipY; y < rig.legTop; y += ROWS) { // not the hem itself: its stitching would show twice
      const a = shift(0, y), b = shift(1, y);
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      // under both halves, the middle of the cloth at their average, so no gap opens between them
      for (const j of [1, 0]) {
        const x0 = j === 0 ? rig.split - band : rig.split, x1 = j === 0 ? rig.split : rig.split + band;
        ctx.drawImage(pieces['wrap' + j], x0, y, x1 - x0, ROWS + 1, x0 + mid[0], y + mid[1], x1 - x0, ROWS + 1);
      }
    }
    for (const j of [1, 0]) {
      for (let y = rig.hipY; y < rig.hemBottom; y += ROWS) {
        const s = shift(j, y);
        ctx.drawImage(pieces['wrap' + j], 0, y, w, ROWS + 1, s[0], y + s[1], w, ROWS + 1);
      }
    }
    ctx.save();
    ctx.translate(l.C[0], l.C[1] + l.drop);
    ctx.rotate(l.lean);
    ctx.translate(-l.C[0], -l.C[1]);
    ctx.drawImage(pieces.torso, 0, 0);
    ctx.restore();
    (rig.arms ?? []).forEach((A, j) => { if (A.front) arm(j); });
    tex.add(i, 0, fx, fy, fw, fh);
  });
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  tex.refresh();
  return { tex: texKey, texScale: 1 / k, originY: (h - top) / (bottom - top) };
}

/**
 * The walk for a sprite, or null if there is no way to make one (no drawn strip and no rig in data):
 *   { frames, ramp, stride (fraction of height), settle (phases), views: { side, toward, away } }
 *   each view: { tex, texScale, originY }. Frames 0..frames-1 are one stride; then for each settle
 *   phase, `ramp` frames easing from the stride into the standing picture.
 */
export function makeWalk(scene, key, cfg, rigs) {
  if (CACHE.has(key)) return CACHE.get(key);
  const T = scene.textures;
  if (!T.exists(key)) return null;
  const src = T.get(key).getSourceImage();
  const w = src.width, h = src.height;
  let info = null;

  const drawnKey = `${key}_walk`;
  if (T.exists(drawnKey)) {
    // a drawn strip always wins
    const tex = T.get(drawnKey);
    const img = tex.getSourceImage();
    const n = stripFrames(scene, drawnKey, w / h);
    const fw = img.width / n;
    for (let i = 0; i < n; i++) if (!tex.has(i)) tex.add(i, 0, i * fw, 0, fw, img.height);
    const v = { tex: drawnKey, texScale: h / img.height, originY: 1 };
    info = { frames: n, ramp: 0, stride: cfg.drawnStride, settle: [0, Math.PI], offset: 0, views: { side: v, toward: v, away: v }, drawn: true };
  } else if (rigs?.[key]) {
    const rig = { ...rigs[key], width: w, height: h };
    const m = buildGait(cfg, rig);
    const n = cfg.frames, R = cfg.ramp;
    const settle = passingPhases(m, n);
    const poses = [];
    // frames start at the first passing pose, so both stopping poses are exact frames
    for (let i = 0; i < n; i++) poses.push(poseAt(m, settle[0] + (i / n) * TAU, 1));
    for (const p of settle) for (let r = 1; r <= R; r++) poses.push(poseAt(m, p, r / (R + 1)));
    // cut the picture once
    const probe = document.createElement('canvas');
    probe.width = w; probe.height = h;
    const pctx = probe.getContext('2d', { willReadFrequently: true });
    pctx.drawImage(src, 0, 0);
    const { parts } = segment(pctx.getImageData(0, 0, w, h).data, w, h, rig);
    const pieces = {};
    for (const [name, data] of Object.entries(parts)) {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').putImageData(new ImageData(data, w, h), 0, 0);
      pieces[name] = c;
    }
    const views = {};
    for (const [name, view] of Object.entries(cfg.views)) views[name] = bakeView(scene, `${key}__walk_${name}`, m, pieces, poses, view, cfg);
    info = { frames: n, ramp: R, stride: cfg.stride, settle, offset: settle[0], views, drawn: false };
  }
  CACHE.set(key, info);
  return info;
}
