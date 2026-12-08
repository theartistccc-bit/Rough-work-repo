// Quick-time events: timing, mash, sequence, rhythm, hold.
import { describe, it, expect } from 'vitest';
import { createQte, sweep, directionOf } from '../src/systems/qte/qte.js';

const run = (q, secs, step = 1 / 60, clip = null) => {
  for (let t = 0; t < secs - 1e-9; t += step) q.update(step, clip === null ? undefined : (clip += step));
  return q;
};

describe('timing', () => {
  it('the marker sweeps back and forth between 0 and 1', () => {
    expect(sweep(0, 1)).toBe(0);
    expect(sweep(0.5, 1)).toBeCloseTo(0.5);
    expect(sweep(1, 1)).toBeCloseTo(1);
    expect(sweep(1.5, 1)).toBeCloseTo(0.5);
    expect(sweep(2, 1)).toBeCloseTo(0);
  });

  it('a press inside the zone succeeds', () => {
    const q = createQte({ kind: 'timing', speed: 1, zone: [0.4, 0.6] });
    run(q, 0.5);
    expect(q.press('action')).toBe('hit');
    expect(q.status).toBe('success');
  });

  it('a press outside the zone uses up an attempt, then fails', () => {
    const q = createQte({ kind: 'timing', speed: 1, zone: [0.4, 0.6], attempts: 2 });
    run(q, 0.1);
    expect(q.press('action')).toBe('miss');
    expect(q.status).toBe('running');
    run(q, 0.1);
    q.press('action');
    expect(q.status).toBe('fail');
  });

  it('running out of time fails; directions are ignored', () => {
    const q = createQte({ kind: 'timing', speed: 1, timeLimit: 2 });
    expect(q.press('up')).toBe(null);
    run(q, 2.1);
    expect(q.status).toBe('fail');
    expect(q.press('action')).toBe(null); // finished QTEs ignore input
  });
});

describe('mash', () => {
  it('fast presses fill the bar in time', () => {
    const q = createQte({ kind: 'mash', perPress: 0.2, drain: 0.25, timeLimit: 2 });
    for (let i = 0; i < 8 && q.status === 'running'; i++) { run(q, 0.2); q.press('action'); }
    expect(q.status).toBe('success');
  });

  it('slow presses drain away and time runs out', () => {
    const q = createQte({ kind: 'mash', perPress: 0.2, drain: 0.25, timeLimit: 2 });
    for (let i = 0; i < 3; i++) { q.press('action'); run(q, 0.6); }
    run(q, 1);
    expect(q.status).toBe('fail');
    expect(q.view().fill).toBeLessThan(1);
  });

  it('the bar never goes below zero', () => {
    const q = createQte({ kind: 'mash', drain: 5, timeLimit: 3 });
    run(q, 1);
    expect(q.fill).toBe(0);
  });
});

describe('sequence', () => {
  it('the right directions in order succeed', () => {
    const q = createQte({ kind: 'sequence', steps: ['down', 'up', 'down'], timeLimit: 3 });
    expect(q.press('down')).toBe('hit');
    expect(q.press('action')).toBe(null); // only directions count
    q.press('up');
    q.press('down');
    expect(q.status).toBe('success');
  });

  it('a wrong direction fails (unless mistakes are allowed)', () => {
    const q = createQte({ kind: 'sequence', steps: ['down', 'up'], timeLimit: 3 });
    expect(q.press('left')).toBe('miss');
    expect(q.status).toBe('fail');
    const r = createQte({ kind: 'sequence', steps: ['down', 'up'], timeLimit: 3, mistakes: 1 });
    r.press('left');
    expect(r.status).toBe('running');
    r.press('down'); r.press('up');
    expect(r.status).toBe('success');
  });

  it('too slow fails', () => {
    const q = createQte({ kind: 'sequence', steps: ['down', 'up'], timeLimit: 1 });
    q.press('down');
    run(q, 1.1);
    expect(q.status).toBe('fail');
    expect(q.view().index).toBe(1);
  });

  it('rejects unknown directions in data', () => {
    expect(() => createQte({ kind: 'sequence', steps: ['north'] })).toThrow();
  });
});

describe('rhythm', () => {
  const beats = [0.4, 1.3, 2.4];

  it('a press on each beat (by clip time) succeeds', () => {
    const q = createQte({ kind: 'rhythm', beats, window: 0.3, need: 2 });
    for (const b of beats) { q.update(0, b + 0.05); expect(q.press('action')).toMatch(/hit|perfect/); }
    expect(q.status).toBe('success');
    expect(q.hits).toBe(3);
  });

  it('a beat that passes its window is a miss; too few hits fails', () => {
    const q = createQte({ kind: 'rhythm', beats, window: 0.3, need: 2 });
    q.update(0, 0.4); q.press('action');
    q.update(0, 3); // the other two went by
    expect(q.results).toEqual(['hit', 'miss', 'miss']);
    expect(q.status).toBe('fail');
  });

  it('a press between beats is a stray and costs nothing', () => {
    const q = createQte({ kind: 'rhythm', beats, window: 0.2 });
    q.update(0, 0.9);
    expect(q.press('action')).toBe('stray');
    expect(q.results).toEqual(['miss', null, null]); // the first beat went by; the next two are untouched
    expect(q.strays).toBe(1);
  });

  it('need 0 never fails (feedback only), and close() settles the rest', () => {
    const q = createQte({ kind: 'rhythm', beats, window: 0.3, need: 0 });
    q.update(0, 1);
    q.close();
    expect(q.status).toBe('success');
  });

  it('one press only counts for one beat', () => {
    const q = createQte({ kind: 'rhythm', beats: [1, 1.2], window: 0.3 });
    q.update(0, 1.1);
    q.press('action');
    expect(q.results.filter((r) => r === 'hit')).toHaveLength(1);
  });
});

describe('hold', () => {
  it('only time spent holding counts', () => {
    const q = createQte({ kind: 'hold', duration: 2 });
    run(q, 1);
    expect(q.progress).toBe(0);
    q.setHeld(true);
    run(q, 1);
    q.setHeld(false);
    run(q, 1);
    expect(q.view().progress).toBeCloseTo(0.5, 1);
    q.setHeld(true);
    run(q, 1.1);
    expect(q.status).toBe('success');
  });
});

describe('input helpers', () => {
  it('a stick pushed far enough becomes a direction', () => {
    expect(directionOf(0, 0)).toBe(null);
    expect(directionOf(0.2, 0.1)).toBe(null);
    expect(directionOf(0, 1)).toBe('down');
    expect(directionOf(0, -0.9)).toBe('up');
    expect(directionOf(-0.8, 0.3)).toBe('left');
    expect(directionOf(0.9, 0.5)).toBe('right');
  });

  it('unknown kinds are rejected', () => {
    expect(() => createQte({ kind: 'dance' })).toThrow();
  });
});
