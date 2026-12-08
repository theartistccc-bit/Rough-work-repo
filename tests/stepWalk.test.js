import { describe, expect, it } from 'vitest';
import { STEP_DEFAULTS, stepPose } from '../src/painted/stepWalk.js';

const at = (u) => stepPose(u, STEP_DEFAULTS);

describe('front-facing step walk', () => {
  it('stands on both feet at each contact', () => {
    for (const u of [0, 0.5]) expect(at(u).lift).toBeCloseTo(0, 6);
  });
  it('lifts one foot, then the other', () => {
    expect(at(0.25).swing).toBe(0);
    expect(at(0.75).swing).toBe(1);
    expect(at(0.25).lift).toBeCloseTo(STEP_DEFAULTS.lift, 6);
    expect(at(0.75).lift).toBeCloseTo(STEP_DEFAULTS.lift, 6);
  });
  it('shifts the weight over the planted leg, opposite each step', () => {
    expect(Math.sign(at(0.25).shift)).toBe(-Math.sign(at(0.75).shift));
  });
  it('keeps the hip bob small and never below standing', () => {
    for (let i = 0; i < 48; i++) {
      const p = at(i / 48);
      expect(p.up).toBeGreaterThanOrEqual(0);
      expect(p.up).toBeLessThanOrEqual(STEP_DEFAULTS.bob + 1e-9);
    }
  });
});
