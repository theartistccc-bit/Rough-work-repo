import { describe, expect, it } from 'vitest';
import { findLegs, gaitPose, walkPose, footAt, solveLeg, legLengths, strideOf, settlePhases } from '../src/art/rig.js';
import { DATA as D } from '../src/data/index.js';

// a 40x100 figure: body block on top, two legs below y=70 with a gap at x=18..21
const figure = (x, y) => {
  if (y < 70) return x >= 8 && x < 32;
  return (x >= 10 && x < 18) || (x >= 22 && x < 30);
};

describe('walking rig (ported)', () => {
  it('finds where the legs separate and the gap between them', () => {
    const r = findLegs(figure, 40, 100);
    expect(r.split).toBeGreaterThanOrEqual(18);
    expect(r.split).toBeLessThanOrEqual(21);
    expect(r.legTop).toBeGreaterThan(60);
    expect(r.legTop).toBeLessThanOrEqual(70);
    expect(r.sep).toBe(70); // exactly where they come apart
    expect(r.sep).toBeGreaterThanOrEqual(r.legTop);
  });

  it('gives up on a figure without two separate legs', () => {
    const blob = (x) => x >= 8 && x < 32;
    expect(findLegs(blob, 40, 100)).toBeNull();
  });

  it('legs swing opposite; the body rises as a leg passes under it; standing is neutral', () => {
    const p = gaitPose(Math.PI / 2);
    expect(p.front).toBeCloseTo(24);
    expect(p.back).toBeCloseTo(-24);
    expect(gaitPose(Math.PI / 2).bob).toBeCloseTo(0);
    expect(gaitPose(0).bob).toBeCloseTo(-3.2);
    const still = gaitPose(1.2, 0);
    expect([still.front, still.back, still.bob, still.lean].every((v) => Math.abs(v) < 1e-9)).toBe(true);
  });
});

describe('two-joint walk', () => {
  const cfg = D.walk;
  const L = legLengths(cfg);
  const TAU = Math.PI * 2;
  const samples = Array.from({ length: 200 }, (_, i) => (i / 200) * TAU);

  it('the settings make a real leg (thigh and shin both positive)', () => {
    expect(L.thigh).toBeGreaterThan(0);
    expect(L.shin).toBeGreaterThan(0);
    expect(cfg.stance).toBeGreaterThan(0.5); // always at least one foot down
    expect(cfg.reach).toBeLessThan(L.leg * 0.6);
  });

  it('a planted leg reaches its foot exactly; a swinging foot never goes below the ground', () => {
    for (const ph of samples) {
      for (const leg of walkPose(ph, cfg).legs) {
        if (leg.stance) {
          expect(leg.foot[0]).toBeCloseTo(leg.target[0], 6);
          expect(leg.foot[1]).toBeCloseTo(1, 6);
        } else {
          expect(leg.foot[1]).toBeLessThanOrEqual(1 + 1e-9);
          expect(Math.abs(leg.foot[0] - leg.target[0])).toBeLessThan(0.02); // close to its path
        }
      }
    }
  });

  it('a planted foot stays on the ground and does not slide', () => {
    const stride = strideOf(cfg);
    let world = null;
    for (let u = 0; u < cfg.stance; u += 0.01) {
      const f = footAt(u, cfg);
      expect(f.stance).toBe(true);
      expect(f.lift).toBe(0);
      const wx = u * stride + f.x; // body position + foot offset
      if (world === null) world = wx;
      expect(wx).toBeCloseTo(world, 9);
    }
  });

  it('there is always a foot on the ground; the swinging foot lifts and lands ahead', () => {
    for (const ph of samples) expect(walkPose(ph, cfg).legs.some((l) => l.stance)).toBe(true);
    const mid = footAt(cfg.stance + (1 - cfg.stance) / 2, cfg);
    expect(mid.stance).toBe(false);
    expect(mid.lift).toBeCloseTo(cfg.lift);
    expect(footAt(0, cfg).x).toBeCloseTo(cfg.reach); // heel strike ahead of the hip
    expect(footAt(0.999, cfg).x).toBeCloseTo(cfg.reach, 2);
  });

  it('knees bend forward, most while the foot swings', () => {
    const bend = (leg) => {
      // angle between thigh and shin
      const t = [Math.sin(leg.thighAngle), Math.cos(leg.thighAngle)];
      const s = [Math.sin(leg.shinAngle), Math.cos(leg.shinAngle)];
      return Math.acos(t[0] * s[0] + t[1] * s[1]);
    };
    const swing = walkPose(TAU * (cfg.stance + 0.1), cfg).legs[0];
    const plant = walkPose(TAU * (cfg.stance / 2), cfg).legs[0];
    expect(swing.stance).toBe(false);
    expect(bend(swing)).toBeGreaterThan(bend(plant));
    expect(swing.thighAngle).toBeGreaterThan(swing.shinAngle); // the knee sits ahead of the shin
    const s = solveLeg(0, 0, 0.3, { thigh: 0.2, shin: 0.2 });
    expect(s.knee[0]).toBeGreaterThan(0); // a bent leg bends forward, never backward
  });

  it('the body is highest as a leg passes under it and dips when both feet are down', () => {
    const passing = walkPose(settlePhases(cfg)[0], cfg).hipY;
    const double = walkPose(0, cfg).hipY; // heel strike: both feet down, far apart
    expect(double).toBeGreaterThan(passing); // y down: larger = lower
    expect(double - passing).toBeLessThan(0.06); // a bob, not a bounce
  });

  it('settles where the feet are side by side', () => {
    for (const ph of settlePhases(cfg)) {
      const [a, b] = walkPose(ph, cfg).legs;
      expect(Math.abs(a.foot[0] - b.foot[0])).toBeLessThan(1e-9);
    }
  });

  it('the baked frames land exactly on the standing phases', () => {
    for (const ph of settlePhases(cfg)) {
      const k = (ph / TAU) * cfg.frames;
      expect(Math.abs(k - Math.round(k))).toBeLessThan(1e-9);
    }
  });
});
