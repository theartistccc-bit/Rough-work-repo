// Dialogue lines. Efik is NEVER invented: lines carry efik: null until a speaker supplies it,
// and the English subtitle is shown instead.

export function fill(text, vars = {}) {
  return text.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));
}

/** What to put on screen for a line id. */
export function displayLine(dialogue, id, vars) {
  const l = dialogue.lines[id];
  if (!l) return { speaker: 'narrator', text: `[missing line: ${id}]`, subtitle: null, efikPending: false };
  const verified = l.efik && l.status === 'verified';
  if (verified) return { speaker: l.speaker, text: fill(l.efik, vars), subtitle: fill(l.en, vars), efikPending: false };
  return { speaker: l.speaker, text: fill(l.en, vars), subtitle: null, efikPending: !l.narration };
}

/**
 * Decide what an NPC says when you talk to them.
 * Returns { conversation } (an id in dialogue.conversations) or { line } (a single idle line id).
 */
export function chooseTalk(dialogue, npcId, { talkedBefore, activity, hunger, fedToday, dayIndex = 0 }) {
  const t = dialogue.talk[npcId];
  if (!t) return { line: null };
  if (!talkedBefore && t.first) return { conversation: t.first };
  if (t.feed && hunger < t.feedWhenHungerBelow && !fedToday) return { conversation: t.feed };
  if (t.byActivity?.[activity]) return { line: t.byActivity[activity] };
  return { line: t.idle[dayIndex % t.idle.length] };
}
