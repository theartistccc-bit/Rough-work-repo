// Fishing: a marker sweeps a bar; pull while it is in the green zone. Skill widens the zone.
import { weightedPick } from '../rng.js';

export function castParams(skill, cfg, rng) {
  const b = cfg.bar;
  const zoneWidth = Math.min(b.maxZone, b.baseZone + skill * b.zonePerSkill);
  const speed = Math.max(b.minSpeed, b.baseSpeed + skill * b.speedPerSkill);
  const zoneStart = 8 + rng() * (84 - zoneWidth);
  return { zoneStart, zoneWidth, speed };
}

/** Move the marker (0..100), bouncing at the ends. */
export function stepMarker(pos, dir, speed, dt) {
  let p = pos + dir * speed * dt;
  let d = dir;
  if (p > 100) { p = 200 - p; d = -1; }
  if (p < 0) { p = -p; d = 1; }
  return { pos: Math.max(0, Math.min(100, p)), dir: d };
}

/** hit + quality 0..1 (1 = dead centre). */
export function resolveCast(params, pos) {
  const { zoneStart, zoneWidth } = params;
  const hit = pos >= zoneStart && pos <= zoneStart + zoneWidth;
  if (!hit) return { hit: false, quality: 0 };
  const centre = zoneStart + zoneWidth / 2;
  return { hit: true, quality: Math.max(0, 1 - Math.abs(pos - centre) / (zoneWidth / 2)) };
}

export function pickFish(cfg, phase, quality, rng) {
  const pool = cfg.fish
    .filter((f) => f.times.includes(phase))
    .map((f) => ({ ...f, weight: f.weight + (quality > 0.7 ? cfg.goodQualityBonusWeight[f.item] ?? 0 : 0) }));
  return weightedPick(pool.length ? pool : cfg.fish, rng).item;
}
