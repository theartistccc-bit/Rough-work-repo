// Helping at the hair compound: the stylist reaches for thread or a comb at a rhythm;
// hand it over while her hand is open. Pure timing rules; the scene only draws them.
// TODO(culture): the technique shown and its name need a hairstylist from the area. See data/hairstyles.json.
import { makeRng } from '../rng.js';

/** Beat times in seconds. cfg: { beats, first, gapMin, gapMax, window } */
export function braidBeats(cfg, seed = 1) {
  const rng = makeRng(seed);
  const out = [];
  let t = cfg.first;
  for (let i = 0; i < cfg.beats; i++) {
    out.push(t);
    t += cfg.gapMin + rng() * (cfg.gapMax - cfg.gapMin);
  }
  return out;
}

/** Which beat (if any) a press at time t lands on. Each beat counts once. */
export function judgePress(beats, taken, t, window) {
  let best = -1, bestD = Infinity;
  beats.forEach((b, i) => {
    const d = Math.abs(t - b);
    if (!taken[i] && d <= window && d < bestD) { best = i; bestD = d; }
  });
  if (best < 0) return { hit: false, beat: -1, quality: 0 };
  return { hit: true, beat: best, quality: 1 - bestD / window };
}

/** Beats whose window has passed without a hand-over. */
export function missedBeats(beats, taken, t, window) {
  return beats.map((b, i) => (!taken[i] && t > b + window ? i : -1)).filter((i) => i >= 0);
}

/** good: share of beats handed over in time -> 'smooth' | 'fine' | 'clumsy' */
export function braidResult(hits, total, cfg) {
  const share = total ? hits / total : 0;
  return { share, grade: share >= cfg.smoothAt ? 'smooth' : share >= cfg.fineAt ? 'fine' : 'clumsy' };
}
