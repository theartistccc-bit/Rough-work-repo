// Gait timing: step rate follows ground speed, the cycle stops with him (finishing its step, then
// easing into the standing picture), walking toward the camera still walks, the same cadence at
// every depth, and the right view for the direction he walks.
import { describe, expect, it } from 'vitest';
import { createGait, advanceGait, gaitFrame, groundDistance, viewFor } from '../src/systems/walk/gait.js';
import { buildGait, passingPhases, stepsPerSecond } from '../src/art/rig.js';
import { DATA as D } from '../src/data/index.js';

const TAU = Math.PI * 2;
const W = D.walk;
const R = D.rigs.chr_player;
const m = buildGait(W, { ...R, width: R.size[0], height: R.size[1] });
const settle = passingPhases(m, W.frames);
const n = W.frames, RAMP = W.ramp;
const frame = (g) => gaitFrame(g, n, RAMP, settle, settle[0]);

/** Walk at `speed` (ground px/s) for `secs`, 60 fps; returns steps taken. */
function walk(g, { speed, height, secs, dx = 1, dy = 0 }) {
  const stride = W.stride * height;
  const dt = 1 / 60;
  let steps = 0;
  if (!g.active) { g.active = true; g.amp = 1; } // already walking: count only steps, not the start pose
  for (let i = 0; i < Math.round(secs * 60); i++) {
    const len = Math.hypot(dx, dy / W.groundYScale);
    const move = speed * dt; // ground distance this frame
    const px = (dx / len) * move, py = (dy / len) * move; // what that is in painting pixels
    const before = g.phase;
    advanceGait(g, { dist: groundDistance(px, py, W.groundYScale), stride, dt, settle, ramp: W.rampTime });
    steps += (g.phase - before + (g.phase < before ? TAU * 2 : 0)) / Math.PI;
  }
  return steps;
}

describe('gait timing', () => {
  it('step rate matches ground speed: steps = 2 x distance / stride', () => {
    const h = 70, speed = W.speed * h;
    const steps = walk(createGait(), { speed, height: h, secs: 2 });
    expect(steps / 2).toBeCloseTo(stepsPerSecond(speed, W.stride * h), 6);
  });

  it('twice as fast takes steps twice as often (no foot sliding at any speed)', () => {
    const slow = walk(createGait(), { speed: 30, height: 70, secs: 1 });
    const fast = walk(createGait(), { speed: 60, height: 70, secs: 1 });
    expect(fast / slow).toBeCloseTo(2, 6);
  });

  it('a bigger (nearer) walker with a proportionally faster speed keeps the same cadence', () => {
    const far = walk(createGait(), { speed: W.speed * 40, height: 40, secs: 1 });
    const near = walk(createGait(), { speed: W.speed * 100, height: 100, secs: 1 });
    expect(near).toBeCloseTo(far, 6);
  });

  it('the walking speed in data gives a normal cadence (1.8-2 steps a second)', () => {
    const sps = stepsPerSecond(W.speed, W.stride);
    expect(sps).toBeGreaterThanOrEqual(1.8);
    expect(sps).toBeLessThanOrEqual(2);
  });

  it('walking toward the camera still cycles the legs, at the same rate as sideways', () => {
    const side = walk(createGait(), { speed: 50, height: 70, secs: 1, dx: 1, dy: 0 });
    const toward = walk(createGait(), { speed: 50, height: 70, secs: 1, dx: 0, dy: 1 });
    expect(toward).toBeCloseTo(side, 6);
  });

  it('standing still never starts the cycle', () => {
    const g = createGait();
    for (let i = 0; i < 60; i++) advanceGait(g, { dist: 0, stride: 40, dt: 1 / 60, settle });
    expect(g.active).toBe(false);
    expect(frame(g)).toBe(-1);
  });

  it('starting eases in from the standing pose through the blend frames, then walks', () => {
    const g = createGait();
    const seen = [];
    for (let i = 0; i < 30; i++) {
      advanceGait(g, { dist: 0.6, stride: 40, dt: 1 / 60, settle, ramp: W.rampTime });
      seen.push(frame(g));
    }
    expect(seen[0]).toBeGreaterThanOrEqual(n); // a blend frame first
    expect(seen[seen.length - 1]).toBeLessThan(n); // then the stride
    const firstWalk = seen.findIndex((f) => f < n);
    expect(firstWalk / 60).toBeLessThanOrEqual(W.rampTime + 0.02);
  });

  it('stopping finishes the step (forward only) to the passing pose, puts the foot down, then stands', () => {
    const g = createGait();
    for (let i = 0; i < 50; i++) advanceGait(g, { dist: 0.6, stride: 40, dt: 1 / 60, settle, ramp: W.rampTime });
    expect(g.amp).toBe(1);
    const before = g.phase;
    let frames = 0;
    const shown = [];
    while (g.active && frames < 120) {
      const p = g.phase;
      advanceGait(g, { dist: 0, stride: 40, dt: 1 / 60, settle, ramp: W.rampTime });
      expect(g.phase).toBeGreaterThanOrEqual(p - 1e-9);
      shown.push(frame(g));
      frames++;
    }
    expect(g.active).toBe(false);
    expect(frames / 60).toBeLessThan(0.75); // finished within three quarters of a second
    expect(g.phase - before).toBeLessThanOrEqual(Math.PI + 1e-9); // never more than one more step
    const u = ((g.phase % TAU) + TAU) % TAU;
    expect(settle.map((s) => ((s % TAU) + TAU) % TAU).some((s) => Math.abs(s - u) < 1e-9)).toBe(true);
    expect(shown.some((f) => f >= n)).toBe(true); // through the blend frames
    expect(shown[shown.length - 1]).toBe(-1); // and then the standing picture
  });

  it('the frame showing when he reaches the passing pose is the passing frame itself', () => {
    for (const s of settle) {
      const g = { phase: s, amp: 1, active: true };
      const f = frame(g);
      expect(f).toBe(Math.round(((s - settle[0]) / TAU) * n) % n);
    }
  });

  it('a jump bigger than a stride (teleport) is not a step', () => {
    const g = createGait();
    advanceGait(g, { dist: 500, stride: 40, dt: 1 / 60, settle });
    expect(g.active).toBe(false);
  });

  it('frames go round in order as he walks', () => {
    const g = createGait();
    const seen = [];
    for (let i = 0; i < 400; i++) {
      advanceGait(g, { dist: 0.5, stride: 40, dt: 1 / 60, settle, ramp: W.rampTime });
      const f = frame(g);
      if (f < n && seen[seen.length - 1] !== f) seen.push(f);
    }
    for (let i = 1; i < seen.length; i++) expect((seen[i] - seen[i - 1] + n) % n).toBe(1);
    expect(new Set(seen).size).toBe(n);
  });
});

describe('which view', () => {
  it('across the screen is the side view; mostly up or down uses the away / toward views', () => {
    expect(viewFor(5, 0, 0.7)).toBe('side');
    expect(viewFor(-5, 1, 0.7)).toBe('side');
    expect(viewFor(0, 3, 0.7)).toBe('toward');
    expect(viewFor(0.5, -3, 0.7)).toBe('away');
  });

  it('a near-diagonal move does not flicker between views', () => {
    // a 45° move on the ground (equal across and toward): whichever view he is in, he keeps it
    expect(viewFor(1, 0.7, 0.7, 'side')).toBe('side');
    expect(viewFor(1, 0.7, 0.7, 'toward')).toBe('toward');
  });

  it('standing still keeps the view', () => {
    expect(viewFor(0, 0, 0.7, 'away')).toBe('away');
  });
});
