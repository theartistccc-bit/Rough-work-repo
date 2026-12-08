// Gait timing: step rate follows ground speed, the cycle stops with him, walking toward the camera
// still walks, and he looks the same speed at every depth.
import { describe, expect, it } from 'vitest';
import { createGait, advanceGait, gaitFrame, groundDistance } from '../src/systems/walk/gait.js';
import { strideOf, stepsPerSecond, settlePhases } from '../src/art/rig.js';
import { DATA as D } from '../src/data/index.js';

const TAU = Math.PI * 2;
const cfg = D.walk;
const settle = settlePhases(cfg);

/** Walk at `speed` (ground px/s) for `secs`, 60 fps; returns steps taken. */
function walk(g, { speed, height, secs, dx = 1, dy = 0 }) {
  const stride = strideOf(cfg) * height;
  const dt = 1 / 60;
  const start = g.phase;
  for (let i = 0; i < Math.round(secs * 60); i++) {
    const len = Math.hypot(dx, dy / cfg.groundYScale);
    const move = speed * dt; // ground distance this frame
    const px = (dx / len) * move, py = (dy / len) * move; // what that is in painting pixels
    advanceGait(g, { dist: groundDistance(px, py, cfg.groundYScale), stride, dt, settle });
  }
  return (g.phase - start) / Math.PI;
}

describe('gait timing', () => {
  it('step rate matches ground speed: steps = 2 x distance / stride', () => {
    const h = 70;
    const stride = strideOf(cfg) * h;
    const speed = cfg.speed * h;
    const steps = walk(createGait(), { speed, height: h, secs: 1 });
    expect(steps).toBeCloseTo(stepsPerSecond(speed, stride), 6);
  });

  it('twice as fast takes steps twice as often (no foot sliding at any speed)', () => {
    const slow = walk(createGait(), { speed: 30, height: 70, secs: 1 });
    const fast = walk(createGait(), { speed: 60, height: 70, secs: 1 });
    expect(fast / slow).toBeCloseTo(2, 6);
  });

  it('a bigger (nearer) walker with a proportionally faster speed keeps the same cadence', () => {
    const far = walk(createGait(), { speed: cfg.speed * 40, height: 40, secs: 1 });
    const near = walk(createGait(), { speed: cfg.speed * 100, height: 100, secs: 1 });
    expect(near).toBeCloseTo(far, 6);
  });

  it('the walking speed in data gives a natural cadence (about 2-3 steps a second)', () => {
    const sps = stepsPerSecond(cfg.speed, strideOf(cfg));
    expect(sps).toBeGreaterThan(1.8);
    expect(sps).toBeLessThan(3);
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
    expect(g.phase).toBe(0);
    expect(gaitFrame(g, cfg.frames)).toBe(-1);
  });

  it('when he stops, the step finishes (forward only) on a standing pose, then the picture stands', () => {
    const g = createGait();
    walk(g, { speed: 50, height: 70, secs: 0.37 });
    expect(g.active).toBe(true);
    expect(gaitFrame(g, cfg.frames)).toBeGreaterThanOrEqual(0);
    const before = g.phase;
    let frames = 0;
    while (g.active && frames < 120) {
      const p = g.phase;
      advanceGait(g, { dist: 0, stride: 40, dt: 1 / 60, settle });
      expect(g.phase).toBeGreaterThanOrEqual(p - 1e-9);
      frames++;
    }
    expect(g.active).toBe(false);
    expect(frames).toBeLessThan(25); // under half a second
    expect(g.phase - before).toBeLessThanOrEqual(Math.PI + 1e-9);
    const u = ((g.phase % TAU) + TAU) % TAU;
    expect(settle.some((s) => Math.abs(s - u) < 1e-9)).toBe(true);
    expect(gaitFrame(g, cfg.frames)).toBe(-1);
  });

  it('a jump bigger than a stride (teleport) is not a step', () => {
    const g = createGait();
    advanceGait(g, { dist: 500, stride: 40, dt: 1 / 60, settle });
    expect(g.active).toBe(false);
  });

  it('frames go round in order as he walks', () => {
    const g = createGait();
    const seen = [];
    for (let i = 0; i < 200; i++) {
      advanceGait(g, { dist: 0.5, stride: 40, dt: 1 / 60, settle });
      const f = gaitFrame(g, cfg.frames);
      if (seen[seen.length - 1] !== f) seen.push(f);
    }
    for (let i = 1; i < seen.length; i++) expect((seen[i] - seen[i - 1] + cfg.frames) % cfg.frames).toBe(1);
    expect(new Set(seen).size).toBe(cfg.frames);
  });
});
