// A walking person made from one still picture. Pure maths (no Phaser, no DOM), tested in Vitest.
//
// The walk is modelled side-on (the sagittal plane) the way gait labs describe it, then drawn by
// moving pieces cut from the picture (src/art/segment.js, src/painted/walkFrames.js):
//   - each leg: planted (stance) 60% of the stride, swinging 40%; the planted foot rolls heel ->
//     flat -> toes and never slides; the swing follows normal hip/knee angle curves (knee ~60° at
//     its most bent, almost straight at heel strike);
//   - the hips ride as high as the planted legs allow (an inverted pendulum), so they dip twice a
//     stride, lowest just after each heel strike;
//   - arms swing opposite the legs (each arm with the other side's leg), elbows bend more in front;
//   - the body leans a little forward, hips and shoulders turn against each other.
// Units: pixels of the source picture. x points the way he walks, y points down. Angles in radians,
// + = forward (thigh/arm ahead of the body, toes up for the foot).

const TAU = Math.PI * 2;
const D2R = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = (u) => ((u % 1) + 1) % 1;
const easeOut = (t) => 1 - (1 - t) * (1 - t);
const easeIn = (t) => t * t;
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * Find where the legs start and the gap between them, from an opacity mask (ported from the older rig).
 * @returns {{ legTop:number, split:number, sep:number }|null}  null if two separate legs can't be found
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
  const probe = Math.round(h * 0.9);
  const two = segments(probe);
  if (two.length < 2) return null;
  const [a, b] = [...two].sort((p, q) => (q[1] - q[0]) - (p[1] - p[0])).slice(0, 2).sort((p, q) => p[0] - q[0]);
  const split = Math.round((a[1] + b[0]) / 2);
  let legTop = probe;
  for (let y = probe; y > h * 0.5; y--) {
    if (segments(y).length >= 2 && !solid(split, y)) legTop = y;
    else break;
  }
  const sep = legTop; // first row (going down) where the legs are apart
  legTop = Math.max(Math.round(h * 0.55), legTop - Math.round(h * 0.03));
  if (h - legTop < h * 0.12) return null;
  return { legTop, split, sep };
}

/** The older rig's simple swing (kept: its tests still document the basic rhythm). */
export function gaitPose(phase, amount = 1) {
  const s = Math.sin(phase);
  return {
    front: 24 * s * amount, back: -24 * s * amount,
    bob: -3.2 * Math.abs(Math.cos(phase)) * amount,
    sway: 1.6 * s * amount, lean: 3 * amount,
  };
}

/** Rotate a foot offset (from the ankle) by pitch p: toes-up positive. */
export function pitchRot(dx, dy, p) {
  const c = Math.cos(p), s = Math.sin(p);
  return [dx * c + dy * s, -dx * s + dy * c];
}

/** Two-joint leg (or arm): root at (0,0), end at (x,y) (y down). The joint bends forward. */
export function solveLeg(x, y, T, S) {
  const D = clamp(Math.hypot(x, y), Math.abs(T - S) + 1e-9, T + S - 1e-9);
  const alpha = Math.atan2(x, y); // from straight down, + = forward
  const beta = Math.acos(clamp((T * T + D * D - S * S) / (2 * T * D), -1, 1));
  const th = alpha + beta;
  const knee = [T * Math.sin(th), T * Math.cos(th)];
  const shin = Math.atan2(x - knee[0], y - knee[1]);
  return { th, flex: th - shin, shin, knee };
}

/** Forward kinematics: thigh angle th, knee flexion flex -> knee and ankle (from the hip). */
export function legFK(th, flex, T, S) {
  const knee = [T * Math.sin(th), T * Math.cos(th)];
  const sa = th - flex;
  return { knee, ankle: [knee[0] + S * Math.sin(sa), knee[1] + S * Math.cos(sa)], shin: sa };
}

/** Effective hip-to-ankle length with the knee bent by f. */
const reachAt = (T, S, f) => Math.sqrt(T * T + S * S + 2 * T * S * Math.cos(f));

/** Cubic Hermite through keys [{u, v, m}] (m = slope per unit u). */
function hermite(keys, u) {
  let k = 0;
  while (k < keys.length - 2 && u > keys[k + 1].u) k++;
  const a = keys[k], b = keys[k + 1];
  const d = b.u - a.u;
  const t = clamp((u - a.u) / d, 0, 1);
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * a.v + (t3 - 2 * t2 + t) * d * a.m + (-2 * t3 + 3 * t2) * b.v + (t3 - t2) * d * b.m;
}
function slopes(keys) {
  for (let i = 1; i < keys.length - 1; i++) keys[i].m = (keys[i + 1].v - keys[i - 1].v) / (keys[i + 1].u - keys[i - 1].u);
  return keys;
}

/**
 * Build a walk from settings (data/paintings.json "walk") and a picture's joints (its "rigs" entry).
 * Everything slow is worked out here once; poseAt is then cheap.
 */
export function buildGait(walk, rig) {
  const h = rig.height;
  const S = walk.stride * h;
  const st = walk.stance;
  const m = {
    walk, rig, h, S, st,
    uFF: walk.footFlat, uHO: walk.heelOff, plant: walk.plant,
    pHS: walk.pitchStrike * D2R, pTO: walk.pitchToeOff * D2R,
  };
  const legs = rig.legs.map((L) => {
    const hipY = L.hipY ?? rig.hipY; // the far hip sits higher in a three-quarter view
    const T = L.knee[1] - hipY;
    const Sh = Math.hypot(L.ankle[0] - L.knee[0], L.ankle[1] - L.knee[1]);
    const g = L.ground - hipY; // ground, from the rest hip
    const hy = L.ground - L.ankle[1];
    // the foot as it is side-on (the picture may show it turned toward us, so shorter)
    const F = walk.foot;
    return { T, S: Sh, g, rest: T + Sh, heel: [-F.heel * h, hy], toe: [F.toe * h, hy], side: L.footSide ?? 1 };
  });
  m.legs = legs;
  const fmin = slopes(walk.stanceKnee.map(([u, f]) => ({ u, v: f * D2R, m: 0 })));

  // ankle of a planted foot, in ground coordinates (x from the hip at heel strike), and the foot pitch
  m.stanceAnkle = (L, u) => {
    const Xa = m.plant * S;
    if (u < m.uFF) {
      const p = m.pHS * (1 - easeOut(u / m.uFF));
      const r = pitchRot(L.heel[0], L.heel[1], p);
      return { x: Xa + L.heel[0] - r[0], y: L.g - r[1], p, contact: 'heel' };
    }
    if (u <= m.uHO) return { x: Xa, y: L.g - L.heel[1], p: 0, contact: 'flat' };
    const p = m.pTO * easeIn(clamp((u - m.uHO) / (st - m.uHO), 0, 1));
    const r = pitchRot(L.toe[0], L.toe[1], p);
    return { x: Xa + L.toe[0] - r[0], y: L.g - r[1], p, contact: 'toe' };
  };

  // hip height through the stride: as high as the planted legs allow with their knees at least as
  // bent as in real walking (fmin), then smoothed. Stored as a table over the stride of leg 0.
  const N = 360;
  const low = new Float64Array(N);
  for (let k = 0; k < N; k++) {
    const u = k / N;
    let need = -Infinity;
    legs.forEach((L, i) => {
      const ui = wrap(u + i * 0.5);
      if (ui > st) return;
      const a = m.stanceAnkle(L, ui);
      const ax = a.x - ui * S;
      const R = reachAt(L.T, L.S, hermite(fmin, ui));
      need = Math.max(need, a.y - Math.sqrt(Math.max(0, R * R - ax * ax)));
    });
    low[k] = need;
  }
  // smooth without lowering the whole curve: widen each dip first (max filter), then blur it
  const sig = walk.hipSmooth * N;
  const r = Math.ceil(2 * sig);
  const wide = new Float64Array(N);
  for (let k = 0; k < N; k++) {
    let v = -Infinity;
    for (let j = -r; j <= r; j++) v = Math.max(v, low[(k + j + N) % N]);
    wide[k] = v;
  }
  const sm = new Float64Array(N);
  for (let k = 0; k < N; k++) {
    let s = 0, wsum = 0;
    for (let j = -Math.ceil(3 * sig); j <= Math.ceil(3 * sig); j++) {
      const wt = Math.exp(-(j * j) / (2 * sig * sig));
      s += wide[(k + j + N) % N] * wt; wsum += wt;
    }
    sm[k] = s / wsum;
  }
  let push = 0;
  for (let k = 0; k < N; k++) push = Math.max(push, low[k] - sm[k]);
  for (let k = 0; k < N; k++) sm[k] += push;
  m.hipTable = sm;
  m.drop = (u) => {
    const x = wrap(u) * N, k = Math.floor(x), t = x - k;
    return lerp(sm[k % N], sm[(k + 1) % N], t);
  };

  // stance: IK from the planted foot
  const stanceAngles = (L, i, ui) => {
    const a = m.stanceAnkle(L, ui);
    const ik = solveLeg(a.x - ui * S, a.y - m.drop(ui - i * 0.5), L.T, L.S);
    return { th: ik.th, flex: ik.flex, p: a.p };
  };
  // swing: the ankle's path (x from the hip, y from the rest hip) and the foot's pitch through keys,
  // joined to the stance with matching speed at toe-off and heel strike; the knee follows by IK
  const du = 0.02;
  m.swingKeys = legs.map((L) => {
    const rel = (u) => { const a = m.stanceAnkle(L, u); return { x: a.x - u * S, y: a.y, p: a.p }; };
    const to0 = rel(st - du), to = rel(st), hs = rel(0), hs1 = rel(du);
    const flatY = L.g - L.heel[1];
    const mk = (name, mid) => slopes([
      { u: st, v: to[name], m: (to[name] - to0[name]) / du },
      ...mid,
      { u: 1, v: hs[name], m: (hs1[name] - hs[name]) / du },
    ]);
    return {
      x: mk('x', walk.swing.map((k) => ({ u: k.u, v: k.x * h }))),
      y: mk('y', walk.swing.map((k) => ({ u: k.u, v: flatY - k.lift * h }))),
      p: mk('p', walk.swing.map((k) => ({ u: k.u, v: k.pitch * D2R }))),
    };
  });
  m.stanceAngles = stanceAngles;
  m.lean = walk.lean * D2R;
  return m;
}

/** Joint angles of leg i at its own stride position ui (0 = its heel strike). */
export function legAngles(m, i, ui) {
  const L = m.legs[i];
  ui = wrap(ui);
  if (ui <= m.st) return { ...m.stanceAngles(L, i, ui), stance: true };
  const K = m.swingKeys[i];
  const ax = hermite(K.x, ui), p = hermite(K.p, ui);
  let ay = hermite(K.y, ui);
  // the swinging foot clears the ground: if the toes or heel would scrape, the ankle rises
  const lowest = Math.max(...[L.toe, L.heel].map(([dx, dy]) => ay + pitchRot(dx, dy, p)[1]));
  // clearance matters mid-swing; at toe-off and heel strike the foot is meant to touch the ground
  const sw = (ui - m.st) / (1 - m.st);
  const limit = L.g - m.walk.clearance * m.h * Math.sin(Math.PI * clamp(sw, 0, 1));
  if (lowest > limit) ay -= lowest - limit;
  // a swinging knee never locks: near full reach the leg eases out instead of snapping straight
  // (soft reach), then meets the exact heel-strike pose over the last few moments
  const rx = ax, ry = ay - m.drop(ui - i * 0.5);
  const D = Math.hypot(rx, ry), Lm = L.T + L.S, soft = m.walk.softReach * Lm, d0 = Lm - soft;
  const k = D > d0 ? (d0 + soft * (1 - Math.exp(-(D - d0) / soft))) / D : 1;
  const w = clamp((1 - sw) / 0.06, 0, 1); // 1 through the swing, easing to 0 at heel strike
  const kk = 1 + (k - 1) * (w * w * (3 - 2 * w));
  const ik = solveLeg(rx * kk, ry * kk, L.T, L.S);
  return { th: ik.th, flex: ik.flex, p, stance: false };
}

/**
 * The whole body at stride phase (0..2π, leg 0's heel strike at 0) and walk amount (0 = the still
 * picture's pose, 1 = full walk). Positions are from the rest hip of each leg (x forward, y down).
 */
export function poseAt(m, phase, amp = 1) {
  const W = m.walk;
  const u = wrap(phase / TAU);
  const drop = m.drop(u) * amp;
  const legs = m.legs.map((L, i) => {
    const ui = wrap(u + i * 0.5);
    const a = legAngles(m, i, ui);
    const th = a.th * amp, flex = a.flex * amp, p = a.p * amp;
    const fk = legFK(th, flex, L.T, L.S);
    // pelvis: the hip of the forward leg turns forward; the swinging side dips a little
    const turn = W.pelvisTurn * m.h * Math.cos(TAU * ui) * amp;
    const dip = a.stance ? 0 : W.pelvisDrop * m.h * Math.sin(Math.PI * (ui - m.st) / (1 - m.st)) * amp;
    const ankleW = [fk.ankle[0], fk.ankle[1] + drop];
    const heel = pitchRot(L.heel[0], L.heel[1], p), toe = pitchRot(L.toe[0], L.toe[1], p);
    return {
      ui, stance: a.stance, th, flex, pitch: p, shin: fk.shin,
      knee: [fk.knee[0], fk.knee[1] + drop], ankle: ankleW,
      heel: [ankleW[0] + heel[0], ankleW[1] + heel[1]], toe: [ankleW[0] + toe[0], ankleW[1] + toe[1]],
      turn, dip,
    };
  });
  // arms: each with the opposite leg (arm 0 forward when leg 1 strikes), a little behind it in time
  const arms = (m.rig.arms ?? []).map((A, i) => {
    const uc = wrap(u + (1 - A.leg) * 0.5 - W.armLag);
    const c = Math.cos(TAU * uc);
    return {
      th: (W.armMean + W.armSwing * c) * D2R * amp,
      flex: (W.elbowBack + (W.elbowFront - W.elbowBack) * (1 + c) / 2 - (A.restFlex ?? 0)) * D2R * amp,
      turn: W.shoulderTurn * m.h * c * amp,
    };
  });
  const lean = (m.lean + W.leanBob * D2R * Math.cos(TAU * 2 * (u - W.lowAt))) * amp;
  return { u, amp, drop, lean, legs, arms };
}

/** How far one full stride (two steps) carries him, as a fraction of his height. */
export const strideOf = (walk) => walk.stride;

/** Steps per second at a ground speed (both in the same units as the stride). */
export const stepsPerSecond = (speed, stride) => (stride > 0 ? (2 * speed) / stride : 0);

/** Phases where the swinging foot passes the planted one (one per step). With n, the second is
 * snapped to the frame grid that starts at the first (frames are laid out from the first passing). */
export function passingPhases(m, n) {
  const out = [];
  for (const i of [0, 1]) {
    let best = null, bestD = Infinity;
    for (let k = 0; k < 2000; k++) {
      const u = k / 2000;
      const pose = poseAt(m, u * TAU);
      const sw = pose.legs[i], pl = pose.legs[1 - i];
      if (sw.stance || !pl.stance) continue;
      const d = Math.abs(sw.ankle[0] - pl.ankle[0]);
      if (d < bestD) { bestD = d; best = u; }
    }
    out.push(best * TAU);
  }
  out.sort((a, b) => a - b);
  if (n) out[1] = out[0] + Math.round(((out[1] - out[0]) / TAU) * n) / n * TAU;
  return out;
}
