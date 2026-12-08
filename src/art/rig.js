// A walking rig cut from one still picture: the body stays whole, the two lower legs are cut out and
// swung in a proper stride. Ported from the older build (findLegs, gaitPose) and extended with a
// two-joint leg (thigh hidden under the wrapper, the visible shin below the knee) so the stance foot
// stays planted, the swing knee bends, the heel strikes ahead and the body bobs with each step.
// Pure maths (no Phaser, no DOM), so every rule is tested in Vitest. Lengths are fractions of the
// figure's height; x points the way he faces, y points down; the ground is y = 1.

/**
 * Find where the legs start and the gap between them, from an opacity mask.
 * @param {(x:number,y:number)=>boolean} solid  is the pixel at x,y part of the figure
 * @returns {{ legTop:number, split:number }|null}  null if two separate legs can't be found
 */
export function findLegs(solid, w, h) {
  const segments = (y) => {
    const out = [];
    let start = -1;
    for (let x = 0; x <= w; x++) {
      const on = x < w && solid(x, y);
      if (on && start < 0) start = x;
      if (!on && start >= 0) { if (x - start >= Math.max(2, w * 0.03)) out.push([start, x - 1]); start = -1; }
    }
    return out;
  };
  // walk up from just above the feet while the row still shows two legs
  const probe = Math.round(h * 0.9);
  const two = segments(probe);
  if (two.length < 2) return null;
  // the gap between the two widest runs
  const [a, b] = [...two].sort((p, q) => (q[1] - q[0]) - (p[1] - p[0])).slice(0, 2).sort((p, q) => p[0] - q[0]);
  const split = Math.round((a[1] + b[0]) / 2);
  let legTop = probe;
  for (let y = probe; y > h * 0.5; y--) {
    if (segments(y).length >= 2 && !solid(split, y)) legTop = y;
    else break;
  }
  const sep = legTop; // the first row (going down) where the two legs are apart
  // stop the cut a little above where the legs separate, so the knees stay joined to the body
  legTop = Math.max(Math.round(h * 0.55), legTop - Math.round(h * 0.03));
  if (h - legTop < h * 0.12) return null; // legs too short to swing
  return { legTop, split, sep };
}

/**
 * Torso motion at a point in the stride. phase runs 0..2π per full stride (two steps).
 * (front/back/bob are the older rig's simple leg swing, kept for reference and tests.)
 */
export function gaitPose(phase, amount = 1) {
  const s = Math.sin(phase);
  return {
    front: 24 * s * amount, // degrees, leg rotation about the knee
    back: -24 * s * amount,
    bob: -3.2 * Math.abs(Math.cos(phase)) * amount, // px, up at mid-stance
    sway: 1.6 * s * amount, // degrees, a little torso counter-rotation
    lean: 3 * amount, // degrees forward while walking
  };
}

const TAU = Math.PI * 2;
const smooth = (t) => t * t * (3 - 2 * t);

/**
 * Walk settings (all from data/paintings.json "walk"):
 *   hip    y of the hip joint at rest        knee  y of the knee (top of the cut-out shin) at rest
 *   reach  how far ahead/behind the hip a foot lands / leaves (fraction of height)
 *   stance part of the stride a foot is on the ground (> 0.5: both feet down for a moment)
 *   lift   how high the swinging foot rises
 */
export function legLengths(cfg) {
  const thigh = cfg.knee - cfg.hip;
  const shin = 1 - cfg.knee;
  return { thigh, shin, leg: thigh + shin };
}

/** How far one full stride (two steps) carries him, as a fraction of his height. No sliding: the
 * stance foot travels 2 x reach backwards (relative to the hip) while the body covers stance x stride. */
export const strideOf = (cfg) => (2 * cfg.reach) / cfg.stance;

/** Steps per second at a ground speed (both in the same units as the stride). */
export const stepsPerSecond = (speed, stride) => (stride > 0 ? (2 * speed) / stride : 0);

/** Where a foot is, relative to the hip, at stride position u (0..1). u = 0 is heel strike. */
export function footAt(u, cfg) {
  u = ((u % 1) + 1) % 1;
  const R = cfg.reach;
  if (u < cfg.stance) return { x: R * (1 - (2 * u) / cfg.stance), lift: 0, stance: true };
  const t = (u - cfg.stance) / (1 - cfg.stance);
  return { x: -R + 2 * R * smooth(t), lift: cfg.lift * Math.sin(Math.PI * t), stance: false };
}

/** Two-joint leg: hip at (0, hipY), foot at (fx, fy). The knee bends forward. */
export function solveLeg(hipY, fx, fy, { thigh, shin }) {
  const dy = fy - hipY;
  let D = Math.hypot(fx, dy);
  D = Math.min(D, thigh + shin - 1e-9);
  const alpha = Math.atan2(fx, dy); // from straight down, + = forward
  const c = (thigh * thigh + D * D - shin * shin) / (2 * thigh * D);
  const beta = Math.acos(Math.max(-1, Math.min(1, c)));
  const th = alpha + beta;
  const knee = [thigh * Math.sin(th), hipY + thigh * Math.cos(th)];
  const shinAngle = Math.atan2(fx - knee[0], fy - knee[1]); // + = foot ahead of the knee
  return { knee, shinAngle, thighAngle: th };
}

/**
 * The whole pose at a phase (0..2π per stride): hip height (the body bobs, highest as a leg passes
 * under it), and for each leg the knee position and the shin angle. Leg 1 is half a stride behind leg 0.
 */
export function walkPose(phase, cfg) {
  const L = legLengths(cfg);
  const u = phase / TAU;
  const feet = [footAt(u, cfg), footAt(u + 0.5, cfg)];
  // hip as high as the planted legs allow, legs almost straight (an inverted pendulum)
  const reach = L.leg * 0.985;
  let H = Infinity;
  for (const f of feet) if (f.stance) H = Math.min(H, Math.sqrt(Math.max(0, reach * reach - f.x * f.x)));
  const hipY = 1 - H;
  const legs = feet.map((f) => {
    const fy = 1 - f.lift;
    const sol = solveLeg(hipY, f.x, fy, L);
    // where the foot really is: a trailing foot out of reach rises a little (the heel peels off)
    const foot = [sol.knee[0] + L.shin * Math.sin(sol.shinAngle), sol.knee[1] + L.shin * Math.cos(sol.shinAngle)];
    return { ...sol, foot, target: [f.x, fy], stance: f.stance };
  });
  const torso = gaitPose(phase, 1);
  return { hipY, drop: hipY - cfg.hip, legs, lean: torso.lean, sway: torso.sway * 0.5 };
}

/** Stride positions to settle on when he stops: the swinging foot passing the planted one. */
export function settlePhases(cfg) {
  const mid = cfg.stance + (1 - cfg.stance) / 2; // mid-swing for leg 0
  return [((mid - 0.5) % 1 + 1) % 1, mid % 1].sort((a, b) => a - b).map((u) => u * TAU);
}
