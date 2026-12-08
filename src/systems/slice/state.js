// State for the video slice: bag, relationships, hunger, results. Pure; all numbers come from data.
// Trades go through the barter system (no money), gifts through the relationship system (NPCs may refuse).
import { add, remove, has, count } from '../inventory/inventory.js';
import { createTraderState, evaluateTrade, applyTrade } from '../barter/barter.js';
import { offerGift, clampPoints } from '../relationships/relationships.js';

export function newSliceState(V, D) {
  const traders = {};
  for (const id of Object.keys(D.barter.traders)) traders[id] = createTraderState(D.barter.traders[id]);
  return {
    inventory: { ...(V.player.inventory ?? {}) },
    relationships: { ...(V.player.relationships ?? {}) },
    hunger: V.player.hunger ?? 80,
    traders,
    tradesToday: {},
    giftsToday: {},
    results: {},
  };
}

const itemName = (D, id) => D.items[id]?.name ?? id;

/** Apply a node's or choice's effects. Returns { state, toasts }. */
export function applyEffects(state, eff, D) {
  if (!eff) return { state, toasts: [] };
  let s = { ...state };
  const toasts = [];
  if (eff.gain) {
    s.inventory = add(s.inventory, eff.gain);
    for (const [id, n] of Object.entries(eff.gain)) toasts.push({ text: `+${n} ${itemName(D, id)}`, icon: id });
  }
  if (eff.lose) {
    const lose = Object.fromEntries(Object.entries(eff.lose).map(([id, n]) => [id, Math.min(n, count(s.inventory, id))]));
    s.inventory = remove(s.inventory, lose);
    for (const [id, n] of Object.entries(lose)) if (n) toasts.push({ text: `−${n} ${itemName(D, id)}`, icon: id });
  }
  if (eff.relationship) {
    s.relationships = { ...s.relationships };
    for (const [id, d] of Object.entries(eff.relationship)) s.relationships[id] = clampPoints((s.relationships[id] ?? 0) + d);
  }
  if (eff.hunger) s.hunger = Math.max(0, Math.min(100, s.hunger + eff.hunger));
  if (eff.result) s.results = { ...s.results, ...eff.result };
  return { state: s, toasts };
}

/** Can the player pick this choice? (e.g. a gift needs the item in the bag) */
export function choiceAvailable(state, choice) {
  const needs = { ...(choice.offer ?? {}), ...(choice.gift ? { [choice.gift.item]: 1 } : {}), ...(choice.needs ?? {}) };
  return has(state.inventory, needs);
}

/**
 * Offer a barter. Returns { ok, reason, state, toasts }. The trader decides from value, stock and willingness;
 * a refusal leaves everything as it was.
 */
export function tryBarter(state, { trader, offer, ask }, D, season) {
  const ctx = {
    items: D.items, barter: D.barter, traderId: trader, traderState: state.traders[trader], season,
    relationship: state.relationships[trader] ?? 0, offer, ask, inventory: state.inventory,
    tradesToday: state.tradesToday[trader] ?? 0,
  };
  const r = evaluateTrade(ctx);
  if (!r.ok) return { ok: false, reason: r.reason, state, toasts: [] };
  const moved = applyTrade(state.traders[trader], state.inventory, offer, ask, D.items);
  const s = {
    ...state,
    inventory: moved.inventory,
    traders: { ...state.traders, [trader]: moved.traderState },
    tradesToday: { ...state.tradesToday, [trader]: (state.tradesToday[trader] ?? 0) + 1 },
    relationships: { ...state.relationships, [trader]: clampPoints((state.relationships[trader] ?? 0) + (D.relationships.trade ?? 0)) },
  };
  const toasts = [
    ...Object.entries(offer).map(([id, n]) => ({ text: `−${n} ${itemName(D, id)}`, icon: id })),
    ...Object.entries(ask).map(([id, n]) => ({ text: `+${n} ${itemName(D, id)}`, icon: id })),
  ];
  return { ok: true, reason: r.reason, state: s, toasts };
}

/** Give a gift. She may refuse (busy, already given today, too much, dislikes it). */
export function tryGift(state, { npc, item }, D, activity = null) {
  const res = offerGift({
    npc: D.npcs[npc], points: state.relationships[npc] ?? 0, activity, giftsToday: state.giftsToday[npc] ?? 0,
    itemId: item, items: D.items, rules: D.relationships,
  });
  let s = { ...state, relationships: { ...state.relationships, [npc]: clampPoints((state.relationships[npc] ?? 0) + res.delta) } };
  const toasts = [];
  if (res.accepted) {
    s.inventory = remove(s.inventory, { [item]: 1 });
    s.giftsToday = { ...s.giftsToday, [npc]: (s.giftsToday[npc] ?? 0) + 1 };
    toasts.push({ text: `−1 ${itemName(D, item)}`, icon: item });
  }
  return { accepted: res.accepted, reason: res.reason, delta: res.delta, state: s, toasts };
}

/** Hearts shown for a relationship, in halves: points / perHeart, capped at max. */
export function heartsFor(points, cfg) {
  const h = Math.round((points / cfg.perHeart) * 2) / 2;
  return Math.max(0, Math.min(cfg.max, h));
}
