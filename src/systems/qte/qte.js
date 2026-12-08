// Quick-time events, reusable. Pure and time-driven (seconds), so every rule is tested in Vitest.
//
//   timing   a marker sweeps back and forth; press while it is inside the zone
//   mash     each press fills a bar that drains; fill it before time runs out
//   sequence press the shown directions in order before time runs out
//   rhythm   press on each beat (beats are times in the clip); enough hits = success
//   hold     keep holding until enough time has built up (never fails)
//
// Every QTE: { kind, status: 'running' | 'success' | 'fail', update(dt, clipTime?), press(input), view() }
// input is 'action' or a direction: 'up' | 'down' | 'left' | 'right'.

export const DIRECTIONS = ['up', 'down', 'left', 'right'];

const clamp01 = (v) => Math.max(0, Math.min(1, v));

function base(kind, cfg) {
  return { kind, cfg, status: 'running', elapsed: 0, timeLimit: cfg.timeLimit ?? Infinity };
}

function finish(q, ok) {
  if (q.status === 'running') q.status = ok ? 'success' : 'fail';
  return q.status;
}

/** Ping-pong 0..1..0 at `speed` full sweeps (0 -> 1) per second. */
export function sweep(t, speed) {
  const p = (t * speed) % 2;
  return p <= 1 ? p : 2 - p;
}

export function createTiming(cfg) {
  const q = base('timing', cfg);
  const [z0, z1] = cfg.zone ?? [0.42, 0.58];
  q.attempts = cfg.attempts ?? 1;
  q.pos = 0;
  q.update = (dt) => {
    if (q.status !== 'running') return q.status;
    q.elapsed += dt;
    q.pos = sweep(q.elapsed, cfg.speed ?? 0.8);
    if (q.elapsed >= q.timeLimit) finish(q, false);
    return q.status;
  };
  q.press = (input) => {
    if (q.status !== 'running' || input !== 'action') return null;
    const hit = q.pos >= z0 && q.pos <= z1;
    if (hit) { finish(q, true); return 'hit'; }
    q.attempts -= 1;
    if (q.attempts <= 0) finish(q, false);
    return 'miss';
  };
  q.view = () => ({ kind: 'timing', pos: q.pos, zone: [z0, z1], attempts: q.attempts, left: Math.max(0, q.timeLimit - q.elapsed) });
  return q;
}

export function createMash(cfg) {
  const q = base('mash', cfg);
  q.fill = 0;
  q.presses = 0;
  const per = cfg.perPress ?? 0.12;
  const drain = cfg.drain ?? 0.25;
  q.update = (dt) => {
    if (q.status !== 'running') return q.status;
    q.elapsed += dt;
    q.fill = Math.max(0, q.fill - drain * dt);
    if (q.elapsed >= q.timeLimit) finish(q, false);
    return q.status;
  };
  q.press = (input) => {
    if (q.status !== 'running' || input !== 'action') return null;
    q.presses += 1;
    q.fill = clamp01(q.fill + per);
    if (q.fill >= 1) finish(q, true);
    return 'hit';
  };
  q.view = () => ({ kind: 'mash', fill: q.fill, left: Math.max(0, q.timeLimit - q.elapsed), presses: q.presses });
  return q;
}

export function createSequence(cfg) {
  const q = base('sequence', cfg);
  const steps = cfg.steps ?? [];
  for (const s of steps) if (!DIRECTIONS.includes(s)) throw new Error(`bad direction ${s}`);
  q.index = 0;
  q.mistakes = 0;
  const allowed = cfg.mistakes ?? 0; // wrong presses forgiven before failing
  q.update = (dt) => {
    if (q.status !== 'running') return q.status;
    q.elapsed += dt;
    if (q.elapsed >= q.timeLimit) finish(q, false);
    return q.status;
  };
  q.press = (input) => {
    if (q.status !== 'running' || !DIRECTIONS.includes(input)) return null;
    if (input === steps[q.index]) {
      q.index += 1;
      if (q.index >= steps.length) finish(q, true);
      return 'hit';
    }
    q.mistakes += 1;
    if (q.mistakes > allowed) finish(q, false);
    return 'miss';
  };
  q.view = () => ({ kind: 'sequence', steps, index: q.index, left: Math.max(0, q.timeLimit - q.elapsed), mistakes: q.mistakes });
  return q;
}

/**
 * Rhythm: beats are clip times. update(dt, clipTime) follows the clip; a beat that passes its window
 * unpressed is a miss. A press near no beat is a stray (does not cost a beat). Success = hits >= need.
 */
export function createRhythm(cfg) {
  const q = base('rhythm', cfg);
  const beats = [...(cfg.beats ?? [])].sort((a, b) => a - b);
  const win = cfg.window ?? 0.3;
  q.results = beats.map(() => null); // null | 'hit' | 'miss'
  q.hits = 0;
  q.strays = 0;
  q.time = 0;
  const need = cfg.need ?? beats.length;
  const settle = () => {
    if (q.results.every((r) => r !== null)) finish(q, q.hits >= need);
  };
  q.update = (dt, clipTime) => {
    if (q.status !== 'running') return q.status;
    q.time = clipTime ?? q.time + dt;
    beats.forEach((b, i) => { if (q.results[i] === null && q.time > b + win) q.results[i] = 'miss'; });
    settle();
    return q.status;
  };
  q.press = (input) => {
    if (q.status !== 'running' || input !== 'action') return null;
    let best = -1, bestD = Infinity;
    beats.forEach((b, i) => {
      const d = Math.abs(q.time - b);
      if (q.results[i] === null && d <= win && d < bestD) { best = i; bestD = d; }
    });
    if (best < 0) { q.strays += 1; return 'stray'; }
    q.results[best] = 'hit';
    q.hits += 1;
    settle();
    return bestD <= win * 0.4 ? 'perfect' : 'hit';
  };
  /** End early (e.g. the clip ended): unresolved beats count as misses. */
  q.close = () => { q.results = q.results.map((r) => r ?? 'miss'); settle(); return q.status; };
  q.view = () => ({ kind: 'rhythm', beats, window: win, time: q.time, results: q.results, hits: q.hits, need });
  return q;
}

export function createHold(cfg) {
  const q = base('hold', cfg);
  q.held = false;
  q.progress = 0;
  const dur = cfg.duration ?? 3;
  q.update = (dt) => {
    if (q.status !== 'running') return q.status;
    q.elapsed += dt;
    if (q.held) q.progress = Math.min(dur, q.progress + dt);
    if (q.progress >= dur) finish(q, true);
    return q.status;
  };
  q.setHeld = (h) => { q.held = !!h; };
  q.press = (input) => (input === 'action' ? 'hold' : null);
  q.view = () => ({ kind: 'hold', held: q.held, progress: q.progress / dur });
  return q;
}

const MAKERS = { timing: createTiming, mash: createMash, sequence: createSequence, rhythm: createRhythm, hold: createHold };

export function createQte(cfg) {
  const make = MAKERS[cfg.kind];
  if (!make) throw new Error(`unknown QTE kind ${cfg.kind}`);
  return make(cfg);
}

/** Turn a joystick vector into a direction once it is pushed past `dead` (screen y points down). */
export function directionOf(x, y, dead = 0.55) {
  if (Math.hypot(x, y) < dead) return null;
  if (Math.abs(x) > Math.abs(y)) return x > 0 ? 'right' : 'left';
  return y > 0 ? 'down' : 'up';
}
