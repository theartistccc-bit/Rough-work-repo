// NPC schedules: where each person is and what they're doing, from the clock alone.
// The player is never an input, so the village keeps living without them.

export function entryAt(schedule, minutes) {
  return schedule.find((e) => minutes >= e.from && minutes < e.to) ?? schedule[schedule.length - 1];
}

export function whereIs(npc, minutes, places) {
  const e = entryAt(npc.schedule, minutes);
  const p = places[e.place] ?? places.away;
  return { place: e.place, activity: e.activity, hidden: !!e.hidden, x: p.x, y: p.y };
}

/** Everyone visible at a place right now. */
export function presentAt(npcs, placeId, minutes) {
  return Object.entries(npcs)
    .filter(([, n]) => { const e = entryAt(n.schedule, minutes); return e.place === placeId && !e.hidden; })
    .map(([id]) => id);
}

/** Small offset so several people at one place don't stand on top of each other. */
export function standOffset(index) {
  const ring = [[-46, 18], [46, 18], [-30, -34], [34, -32], [0, 44], [-70, -6], [72, -4], [0, -56]];
  return ring[index % ring.length];
}
