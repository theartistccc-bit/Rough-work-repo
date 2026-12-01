// Quests complete from facts about the game (flags, counters, who you've talked to).
// Order is loose: a quest unlocks when everything it requires is done.

export function initQuests(defs, chapter) {
  const status = {};
  for (const id of chapter.quests) status[id] = defs[id].requires.length ? 'locked' : 'active';
  return { status };
}

export function conditionMet(cond, facts) {
  switch (cond.type) {
    case 'flag': return !!facts.flags[cond.flag];
    case 'talk': return !!facts.talked[cond.npc];
    case 'counter': return (facts.counters[cond.counter] ?? 0) >= cond.min;
    default: return false;
  }
}

/** Re-check every quest until nothing changes. */
export function updateQuests(questState, defs, facts) {
  const status = { ...questState.status };
  const completed = [], unlocked = [];
  let changed = true;
  while (changed) {
    changed = false;
    for (const id of Object.keys(status)) {
      const d = defs[id];
      if (status[id] === 'locked' && d.requires.every((r) => status[r] === 'done')) {
        status[id] = 'active'; unlocked.push(id); changed = true;
      }
      if (status[id] === 'active' && conditionMet(d.complete, facts)) {
        status[id] = 'done'; completed.push(id); changed = true;
      }
    }
  }
  return { state: { status }, completed, unlocked: unlocked.filter((id) => !completed.includes(id)) };
}

export function activeQuests(questState, chapter) {
  return chapter.quests.filter((id) => questState.status[id] === 'active');
}

export function chapterDone(questState, chapter) {
  return chapter.quests.every((id) => questState.status[id] === 'done');
}
