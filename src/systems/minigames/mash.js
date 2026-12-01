// Labour mini-game: tap to work; each tap is one unit of work toward a repair.
// Kept tiny on purpose: progress itself lives in the repair system.
export function mashProgress(taps, needed) {
  return Math.max(0, Math.min(1, taps / needed));
}
