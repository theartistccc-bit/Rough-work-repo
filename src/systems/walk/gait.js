// Gait timing: the walk cycle is driven by the distance actually covered on the ground, so the feet
// never slide whatever the speed (stick, tap-to-walk or keys). Starting, the stride eases in from
// the standing pose; stopping, he finishes the step he is in (to where the swinging foot passes the
// planted one), then puts the foot down and stands. Pure, tested in Vitest.

const TAU = Math.PI * 2;

export function createGait() {
  return { phase: 0, amp: 0, active: false, moving: false, landing: false };
}

/** Ground distance of a move. The painting is seen from above at an angle, so a step toward or away
 * from the camera covers fewer pixels on screen: yScale (< 1) undoes that. */
export function groundDistance(dx, dy, yScale = 0.7) {
  return Math.hypot(dx, dy / yScale);
}

const wrapPhase = (p) => ((p % TAU) + TAU) % TAU;

/**
 * Advance the gait by a frame.
 *   dist    ground distance moved this frame        stride  ground distance of one full stride
 *   dt      seconds                                 settle  phases (0..2π) where the feet pass
 *   ramp    seconds to ease in or out               settleRate  how fast the last step finishes (rad/s)
 */
export function advanceGait(g, { dist, stride, dt, settle = [0, Math.PI], ramp = 0.15, settleRate = TAU * 1.2 }) {
  // a jump of more than a stride (teleport, scene change) is not walking
  if (dist > 1e-6 && stride > 0 && dist < stride) {
    if (!g.active) { g.phase = settle[0]; g.amp = 0; g.active = true; }
    g.landing = false;
    g.phase += (dist / stride) * TAU;
    g.amp = Math.min(1, g.amp + dt / ramp);
    g.moving = true;
  } else if (g.active) {
    g.moving = false;
    if (!g.landing && g.amp >= 1) {
      // finish the step: forward (never back) to the next passing pose
      const base = Math.floor(g.phase / TAU) * TAU;
      const target = [...settle, ...settle.map((p) => p + TAU)].map((p) => base + p).find((p) => p >= g.phase - 1e-9);
      g.phase = Math.min(target, g.phase + settleRate * dt);
      if (g.phase >= target - 1e-9) { g.phase = target; g.landing = true; }
    } else {
      // put the foot down
      g.landing = true;
      g.amp = Math.max(0, g.amp - dt / ramp);
      if (g.amp <= 0) { g.active = false; g.landing = false; }
    }
  }
  if (g.phase >= TAU * 4) g.phase -= TAU * 2; // keep the number small, same pose
  return g;
}

/**
 * Which frame to show, or -1 for the standing picture. Frames 0..n-1 are one stride; then for each
 * settle phase, R frames between standing and walking (walk amount 1/(R+1) .. R/(R+1)).
 * offset: the phase frame 0 shows.
 */
export function gaitFrame(g, n, R = 0, settle = [0, Math.PI], offset = 0) {
  if (!g.active) return -1;
  const u = wrapPhase(g.phase - offset) / TAU; // frame 0 is drawn at phase `offset`
  if (R === 0 || g.amp >= (R + 0.5) / (R + 1)) return Math.round(u * n) % n;
  const level = Math.max(1, Math.round(g.amp * (R + 1)));
  // the blend frames belong to the nearest passing pose
  const ph = wrapPhase(g.phase);
  let best = 0, bestD = Infinity;
  settle.forEach((s, i) => {
    const d = Math.min(Math.abs(ph - wrapPhase(s)), TAU - Math.abs(ph - wrapPhase(s)));
    if (d < bestD) { bestD = d; best = i; }
  });
  return n + best * R + (level - 1);
}

/** Which baked view suits a move: across the screen, toward the camera (down) or away (up).
 * Keeps the current view unless the new direction is clearly different. */
export function viewFor(dx, dy, yScale, current = 'side') {
  const gx = Math.abs(dx), gy = Math.abs(dy / yScale);
  if (gx < 1e-9 && gy < 1e-9) return current;
  const vertical = current === 'side' ? gy > gx * 1.4 : gy * 1.4 > gx;
  return vertical ? (dy > 0 ? 'toward' : 'away') : 'side';
}
