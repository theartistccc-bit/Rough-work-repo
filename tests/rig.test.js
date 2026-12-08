// The walk's physics, checked against how people really walk (gait-lab norms and the animator's
// contact / down / passing / up breakdown). Units: pixels of the source picture; h = its height.
import { describe, expect, it } from 'vitest';
import { findLegs, gaitPose, buildGait, poseAt, legAngles, solveLeg, passingPhases, stepsPerSecond } from '../src/art/rig.js';
import { layout } from '../src/painted/walkFrames.js';
import { DATA as D } from '../src/data/index.js';

const TAU = Math.PI * 2;
const DEG = 180 / Math.PI;
const W = D.walk;
const R = D.rigs.chr_player;
const rig = { ...R, width: R.size[0], height: R.size[1] };
const m = buildGait(W, rig);
const h = rig.height;
const N = 400;
const us = Array.from({ length: N }, (_, k) => k / N);

// a 40x100 figure: body block on top, two legs below y=70 with a gap at x=18..21
const figure = (x, y) => {
  if (y < 70) return x >= 8 && x < 32;
  return (x >= 10 && x < 18) || (x >= 22 && x < 30);
};

describe('finding the legs (ported)', () => {
  it('finds where the legs separate and the gap between them', () => {
    const r = findLegs(figure, 40, 100);
    expect(r.split).toBeGreaterThanOrEqual(18);
    expect(r.split).toBeLessThanOrEqual(21);
    expect(r.legTop).toBeGreaterThan(60);
    expect(r.legTop).toBeLessThanOrEqual(70);
    expect(r.sep).toBe(70);
  });

  it('gives up on a figure without two separate legs', () => {
    expect(findLegs((x) => x >= 8 && x < 32, 40, 100)).toBeNull();
  });

  it('the older simple swing: legs opposite, neutral when standing', () => {
    expect(gaitPose(Math.PI / 2).front).toBeCloseTo(24);
    expect(gaitPose(Math.PI / 2).back).toBeCloseTo(-24);
    const still = gaitPose(1.2, 0);
    expect([still.front, still.back, still.bob, still.lean].every((v) => Math.abs(v) < 1e-9)).toBe(true);
  });
});

describe('a planted foot never slides', () => {
  // ground position of a point of leg i at its stride position ui: hip has moved ui x stride
  const world = (i, ui, part) => {
    const u = ((ui - i * 0.5) % 1 + 1) % 1;
    const L = poseAt(m, u * TAU).legs[i];
    return [L[part][0] + ui * m.S, L[part][1]];
  };
  for (const i of [0, 1]) {
    const g = m.legs[i].g;
    it(`leg ${i}: heel fixed at heel strike, whole foot while flat, toes at push-off`, () => {
      const check = (from, to, part) => {
        const ref = world(i, from, part);
        for (let ui = from; ui <= to; ui += 0.005) {
          const p = world(i, ui, part);
          expect(p[0]).toBeCloseTo(ref[0], 6);
          expect(p[1]).toBeCloseTo(g, 6); // on the ground
        }
      };
      check(0, W.footFlat, 'heel');
      check(W.footFlat, W.heelOff, 'heel');
      check(W.footFlat, W.heelOff, 'toe');
      check(W.heelOff, W.stance, 'toe');
    });
  }

  it('on screen too: walking across, the planted foot moves back exactly as fast as he moves on', () => {
    const i = 0;
    const at = (ui) => layout(m, poseAt(m, ui * TAU), W.views.side).legs[i].ankle;
    const a = at(W.footFlat), b = at(W.heelOff);
    expect(b[0] - a[0]).toBeCloseTo(-(W.heelOff - W.footFlat) * m.S, 6);
    expect(b[1]).toBeCloseTo(a[1], 6);
  });

  it('on screen too: walking toward the camera, the planted foot moves up as fast as he comes down', () => {
    const at = (ui) => layout(m, poseAt(m, ui * TAU), W.views.toward).legs[0].ankle;
    const a = at(W.footFlat), b = at(W.heelOff);
    expect(b[0]).toBeCloseTo(a[0], 6);
    expect(b[1] - a[1]).toBeCloseTo(-(W.heelOff - W.footFlat) * m.S * W.groundYScale, 6);
  });
});

describe('legs move like a real walk', () => {
  it('stance about 60% of the stride, always at least one foot down, both down twice per stride', () => {
    expect(W.stance).toBeGreaterThan(0.55);
    expect(W.stance).toBeLessThan(0.65);
    let both = 0;
    for (const u of us) {
      const legs = poseAt(m, u * TAU).legs;
      expect(legs.some((l) => l.stance)).toBe(true);
      if (legs.every((l) => l.stance)) both++;
    }
    expect(both / N).toBeCloseTo(2 * (W.stance - 0.5), 1);
  });

  it('the knee is almost straight at heel strike and most bent (about 60°) in early swing', () => {
    for (const i of [0, 1]) {
      expect(legAngles(m, i, 0).flex * DEG).toBeLessThan(10);
      let best = 0, at = 0;
      for (const u of us) { const f = legAngles(m, i, u).flex; if (f > best) { best = f; at = u; } }
      expect(best * DEG).toBeGreaterThan(50);
      expect(best * DEG).toBeLessThan(70);
      expect(at).toBeGreaterThan(W.stance); // in the swing
      expect(at).toBeLessThan(0.8);
    }
  });

  it('knees bend forward only, and stay fairly straight while carrying the body', () => {
    for (const i of [0, 1]) for (const u of us) {
      const a = legAngles(m, i, u);
      expect(a.flex).toBeGreaterThan(-1e-6);
      if (a.stance && u > 0.2 && u < 0.45) expect(a.flex * DEG).toBeLessThan(25);
    }
    expect(solveLeg(0, 0.3, 0.2, 0.2).knee[0]).toBeGreaterThan(0);
  });

  it('the thigh swings about 25-35° ahead at heel strike and 5-20° behind at push-off', () => {
    for (const i of [0, 1]) {
      expect(legAngles(m, i, 0).th * DEG).toBeGreaterThan(22);
      expect(legAngles(m, i, 0).th * DEG).toBeLessThan(36);
      const back = Math.min(...us.map((u) => legAngles(m, i, u).th));
      expect(back * DEG).toBeLessThan(-5);
      expect(back * DEG).toBeGreaterThan(-20);
    }
  });

  it('heel strikes with toes up, push-off on the toes (heel up)', () => {
    expect(legAngles(m, 0, 0).p * DEG).toBeGreaterThan(8);
    expect(legAngles(m, 0, W.stance).p * DEG).toBeLessThan(-20);
  });

  it('the swinging foot never scrapes or dips below the ground', () => {
    for (const u of us) for (const [i, l] of poseAt(m, u * TAU).legs.entries()) {
      if (l.stance) continue;
      expect(Math.max(l.heel[1], l.toe[1])).toBeLessThanOrEqual(m.legs[i].g + 1e-6);
    }
  });

  it('a stride is about 0.75-0.9 of his height, at about 1.8-2 steps a second', () => {
    expect(W.stride).toBeGreaterThanOrEqual(0.72);
    expect(W.stride).toBeLessThanOrEqual(0.92);
    const sps = stepsPerSecond(W.speed, W.stride);
    expect(sps).toBeGreaterThanOrEqual(1.8);
    expect(sps).toBeLessThanOrEqual(2.0);
  });
});

describe('the body', () => {
  const drop = us.map((u) => m.drop(u));

  it('the hips drop and rise twice a stride, by a few percent of his height', () => {
    const range = Math.max(...drop) - Math.min(...drop);
    expect(range / h).toBeGreaterThan(0.015);
    expect(range / h).toBeLessThan(0.05);
    // twice: the second half of the stride repeats the first
    for (let k = 0; k < N / 2; k++) expect(Math.abs(drop[k] - drop[k + N / 2])).toBeLessThan(0.006 * h);
  });

  it('the hips are lowest just after each heel strike and highest as the legs pass', () => {
    const low = drop.indexOf(Math.max(...drop)) / N; // y points down: the biggest drop is the lowest
    const after = Math.min((low + 1) % 0.5, low % 0.5);
    expect(after).toBeGreaterThan(0);
    expect(after).toBeLessThan(0.12);
    const high = drop.indexOf(Math.min(...drop)) / N;
    const pass = passingPhases(m, 400).map((p) => p / TAU);
    expect(Math.min(...pass.map((p) => Math.abs(p - high)))).toBeLessThan(0.1);
  });

  it('he leans slightly forward while walking, and not at all standing', () => {
    for (const u of us) {
      const l = poseAt(m, u * TAU).lean * DEG;
      expect(l).toBeGreaterThan(1);
      expect(l).toBeLessThan(6);
    }
    expect(poseAt(m, 1, 0).lean).toBe(0);
  });

  it('arms swing opposite their own leg (with the other leg), and opposite each other', () => {
    const corr = (a, b) => {
      const ma = a.reduce((s, v) => s + v, 0) / a.length, mb = b.reduce((s, v) => s + v, 0) / b.length;
      let num = 0, da = 0, db = 0;
      a.forEach((v, k) => { num += (v - ma) * (b[k] - mb); da += (v - ma) ** 2; db += (b[k] - mb) ** 2; });
      return num / Math.sqrt(da * db);
    };
    const poses = us.map((u) => poseAt(m, u * TAU));
    const arm = (j) => poses.map((p) => p.arms[j].th);
    const thigh = (i) => poses.map((p) => p.legs[i].th);
    expect(corr(arm(0), thigh(0))).toBeLessThan(-0.8);
    expect(corr(arm(1), thigh(1))).toBeLessThan(-0.8);
    expect(corr(arm(0), thigh(1))).toBeGreaterThan(0.8);
    expect(corr(arm(0), arm(1))).toBeLessThan(-0.95);
    // elbows bend more as the arm comes forward
    expect(corr(arm(0), poses.map((p) => p.arms[0].flex))).toBeGreaterThan(0.9);
  });

  it('hips and shoulders turn against each other', () => {
    const poses = us.map((u) => poseAt(m, u * TAU));
    // the near hip comes forward with the near leg while the near shoulder goes back
    let dot = 0, na = 0, nb = 0;
    for (const p of poses) { dot += p.legs[0].turn * p.arms[0].turn; na += p.legs[0].turn ** 2; nb += p.arms[0].turn ** 2; }
    expect(dot / Math.sqrt(na * nb)).toBeLessThan(-0.9);
  });
});

describe('smooth frames', () => {
  it('no joint jumps between neighbouring moments (no popping)', () => {
    let prev = layout(m, poseAt(m, 0), W.views.side);
    for (let k = 1; k <= N; k++) {
      const cur = layout(m, poseAt(m, (k / N) * TAU), W.views.side);
      const pts = (l) => [...l.legs.flatMap((g) => [g.knee, g.ankle, g.heel, g.toe]), ...l.arms.flatMap((a) => [a.elbow, a.wrist])];
      const a = pts(prev), b = pts(cur);
      a.forEach((p, j) => expect(Math.hypot(p[0] - b[j][0], p[1] - b[j][1])).toBeLessThan(0.012 * h));
      prev = cur;
    }
  });

  it('the stopping pose is on a baked frame, with the feet passing each other', () => {
    const pass = passingPhases(m, W.frames);
    expect(pass).toHaveLength(2);
    for (const p of pass) {
      const k = ((p - pass[0]) / TAU) * W.frames; // frames are laid out from the first passing
      expect(Math.abs(k - Math.round(k))).toBeLessThan(1e-9);
      const [a, b] = poseAt(m, p).legs;
      expect(Math.abs(a.ankle[0] - b.ankle[0])).toBeLessThan(0.05 * h);
    }
  });

  it('walk amount 0 is exactly the standing picture', () => {
    const p = poseAt(m, 2.1, 0);
    expect(p.drop).toBe(0);
    for (const l of p.legs) for (const v of [l.th, l.flex, l.pitch]) expect(Math.abs(v)).toBeLessThan(1e-12);
    for (const a of p.arms) expect(Math.abs(a.th) + Math.abs(a.flex)).toBeLessThan(1e-12);
    const lay = layout(m, p, W.views.side);
    rig.legs.forEach((L, i) => {
      expect(lay.legs[i].knee[0]).toBeCloseTo(L.knee[0], 6);
      expect(lay.legs[i].knee[1]).toBeCloseTo(L.knee[1], 6);
    });
  });
});
