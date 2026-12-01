// Relationships and gifts. NPCs have agency: they can be busy, refuse, or disagree.

export function stageOf(points, stages) {
  let s = stages[0];
  for (const st of stages) if (points >= st.min) s = st;
  return s;
}

/**
 * Offer a gift. Returns { accepted, reason, delta } where reason is
 * like | neutral | dislike | busy | already | toomuch.
 */
export function offerGift({ npc, points, activity, giftsToday, itemId, items, rules }) {
  const g = rules.gifts;
  if (npc.busyActivities?.includes(activity)) return { accepted: false, reason: 'busy', delta: 0 };
  if (giftsToday >= g.perDay) return { accepted: false, reason: 'already', delta: 0 };
  const stage = stageOf(points, rules.stages).id;
  const cap = g.tooMuchValueForStage[stage];
  if (cap !== undefined && (items[itemId]?.base ?? 0) > cap) return { accepted: false, reason: 'toomuch', delta: 0 };
  if (npc.dislikes?.includes(itemId)) return { accepted: false, reason: 'dislike', delta: g.dislike };
  if (npc.likes?.includes(itemId)) return { accepted: true, reason: 'like', delta: g.like };
  return { accepted: true, reason: 'neutral', delta: g.neutral };
}

export const clampPoints = (p) => Math.max(0, Math.min(100, p));
