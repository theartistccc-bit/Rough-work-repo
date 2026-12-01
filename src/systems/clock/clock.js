// Game time is minutes after midnight on the current day. There are no clocks in the village,
// so the player only ever sees the phase of day, never hours.

export function phaseOf(minutes, cfg) {
  if (minutes < 720) return 'morning';
  if (minutes < cfg.eveningStart) return 'afternoon';
  if (minutes < cfg.nightStart) return 'evening';
  return 'night';
}

export const PHASE_LABEL = { morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening', night: 'Night' };

export function isNight(minutes, cfg) {
  return phaseOf(minutes, cfg) === 'night';
}

/** 0 = full day light, 1 = deepest night. */
export function darkness(minutes, cfg) {
  if (minutes < cfg.eveningStart) return minutes < cfg.dayStart ? 1 : 0;
  if (minutes < cfg.nightStart) return (minutes - cfg.eveningStart) / (cfg.nightStart - cfg.eveningStart);
  return 1;
}

/** Real seconds -> game minutes. */
export function gameMinutes(realSeconds, cfg) {
  return realSeconds / cfg.realSecondsPerGameMinute;
}
