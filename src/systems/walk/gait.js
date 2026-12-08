// Gait timing: the walk cycle is driven by the distance actually covered on the ground, so the feet
// never slide whatever the speed (stick, tap-to-walk or keys). When he stops, the cycle finishes the
// step it is in, then he stands. Pure, tested in Vitest.

const TAU = Math.PI * 2;

export function createGait() {
  return { phase: 0, active: false, moving: false };
}

/** Ground distance of a move. The painting is seen from above at an angle, so a step toward or away
 * from the camera covers fewer pixels on screen: yScale (< 1) undoes that. */
export function groundDistance(dx, dy, yScale = 0.7) {
  return Math.hypot(dx, dy / yScale);
}

/**
 * Advance the gait by a frame.
 *   dist    ground distance moved this frame        stride  ground distance of one full stride
 *   dt      seconds                                 settle  phases (0..2π) that look like standing
 *   settleRate  how fast the last step finishes (radians/second)
 */
export function advanceGait(g, { dist, stride, dt, settle = [0, Math.PI], settleRate = TAU * 1.6 }) {
  // a jump of more than a stride (teleport, scene change) is not walking
  if (dist > 1e-6 && stride > 0 && dist < stride) {
    g.phase += (dist / stride) * TAU;
    g.active = true;
    g.moving = true;
  } else if (g.active) {
    g.moving = false;
    // finish the step: go forward (never back) to the next standing-like phase
    const base = Math.floor(g.phase / TAU) * TAU;
    const targets = [...settle, ...settle.map((p) => p + TAU)].map((p) => base + p);
    const target = targets.find((p) => p >= g.phase - 1e-9);
    g.phase = Math.min(target, g.phase + settleRate * dt);
    if (g.phase >= target - 1e-9) { g.phase = target; g.active = false; }
  }
  if (g.phase >= TAU * 4) g.phase -= TAU * 2; // keep the number small, same pose
  return g;
}

/** Which of n frames (one stride) to show, or -1 for the standing picture. */
export function gaitFrame(g, n) {
  if (!g.active) return -1;
  const u = (((g.phase / TAU) % 1) + 1) % 1;
  return Math.round(u * n) % n;
}
