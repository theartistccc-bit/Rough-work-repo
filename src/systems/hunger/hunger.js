// Hunger: 0 (starving) .. max (well fed). Config in data/rules.json "hunger".

export function tickHunger(hunger, minutes, cfg) {
  return Math.max(0, Math.min(cfg.max, hunger - minutes * cfg.decayPerMinute));
}

export function hungerState(hunger, cfg) {
  return cfg.states.find((s) => hunger < s.below) ?? cfg.states[cfg.states.length - 1];
}

export function speedMultiplier(hunger, cfg) {
  return hungerState(hunger, cfg).speed;
}

export function canWork(hunger, cfg) {
  return hunger >= cfg.minToWork && hungerState(hunger, cfg).canWork;
}

/** Eat one unit. Raw food (food: 0) must be cooked first. */
export function eat(hunger, itemId, items, cfg) {
  const food = items[itemId]?.food ?? 0;
  if (food <= 0) return { ok: false, reason: 'raw', hunger };
  return { ok: true, hunger: Math.min(cfg.max, hunger + food) };
}

/** Labour costs hunger. Too weak = refused. */
export function spendEnergy(hunger, cost, cfg) {
  if (!canWork(hunger, cfg)) return { ok: false, reason: 'weak', hunger };
  return { ok: true, hunger: Math.max(0, hunger - cost) };
}
