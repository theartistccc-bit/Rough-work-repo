// Barter: no money. Value = base x scarcity x season x need x relationship,
// limited by the trader's stock and willingness. All numbers come from data/barter.json.
import { count, add, remove } from '../inventory/inventory.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function createTraderState(def) {
  return { stock: { ...def.stock } };
}

/** Holding little of something makes a trader value it more; holding a lot, less. */
export function scarcityFactor(stock, typical, cfg) {
  const t = Math.max(1, typical);
  return clamp(1 + (t - stock) / (2 * t), cfg.min, cfg.max);
}

export function relationshipFactor(points, cfg) {
  return Math.min(cfg.max, 1 + Math.max(0, points) * cfg.perPoint);
}

/**
 * Value of `qty` units of an item to this trader.
 * side 'offer' = the player gives it (need and relationship apply);
 * side 'ask'   = the player wants it from her.
 */
export function tradeValue(itemId, qty, ctx) {
  const { items, barter, traderId, traderState, season, relationship = 0, side } = ctx;
  const item = items[itemId];
  if (!item) return 0;
  const trader = barter.traders[traderId];
  const scarcity = item.service
    ? 1
    : scarcityFactor(count(traderState.stock, itemId), trader.typical[itemId] ?? barter.defaultTypicalStock, barter.scarcity);
  const seasonF = barter.seasons[season]?.[itemId] ?? 1;
  const need = side === 'offer' ? (trader.wants[itemId] ?? 1) : 1;
  const rel = side === 'offer' ? relationshipFactor(relationship, barter.relationship) : 1;
  return item.base * scarcity * seasonF * need * rel * qty;
}

const total = (bundle, ctx, side) =>
  Object.entries(bundle).reduce((s, [id, n]) => s + tradeValue(id, n, { ...ctx, side }), 0);

const nonEmpty = (b) => b && Object.values(b).some((n) => n > 0);

/**
 * Decide whether the trader accepts. Returns
 * { ok, reason, offerValue, askValue, ratio }, reason one of:
 * accept | generous | short | closed | tired | empty | missing | refuse_item | refuse_stock
 */
export function evaluateTrade(ctx) {
  const { items, barter, traderId, traderState, offer, ask, isOpen = true, tradesToday = 0, inventory = {} } = ctx;
  const trader = barter.traders[traderId];
  const fail = (reason) => ({ ok: false, reason, offerValue: 0, askValue: 0, ratio: 0 });

  if (!isOpen) return fail('closed');
  if (tradesToday >= trader.tradesPerDay) return fail('tired');
  if (!nonEmpty(offer) || !nonEmpty(ask)) return fail('empty');

  for (const [id, n] of Object.entries(offer)) {
    if (items[id]?.service) {
      if (n > barter.labour.maxUnitsPerTrade) return fail('missing');
    } else if (count(inventory, id) < n) return fail('missing');
  }
  if (Object.keys(offer).some((id) => offer[id] > 0 && trader.refuses.includes(id))) return fail('refuse_item');
  if (Object.entries(ask).some(([id, n]) => count(traderState.stock, id) < n)) return fail('refuse_stock');

  const offerValue = total(offer, ctx, 'offer');
  const askValue = total(ask, ctx, 'ask') * trader.margin;
  const ratio = askValue > 0 ? offerValue / askValue : 0;
  if (ratio < 1) return { ok: false, reason: 'short', offerValue, askValue, ratio };
  return { ok: true, reason: ratio >= barter.generousRatio ? 'generous' : 'accept', offerValue, askValue, ratio };
}

/** Move goods both ways. Labour (a service) never enters stock or leaves the inventory. */
export function applyTrade(traderState, inventory, offer, ask, items = null) {
  const isService = (id) => (items ? items[id]?.service : id === 'labour');
  const goodsOffered = Object.fromEntries(Object.entries(offer).filter(([id]) => !isService(id)));
  return {
    traderState: { ...traderState, stock: remove(add(traderState.stock, goodsOffered), ask) },
    inventory: add(remove(inventory, goodsOffered), ask),
  };
}

/** Largest amount of `wantItem` she would give for the offer (0 if none). */
export function quoteMax(ctx, wantItem) {
  for (let q = count(ctx.traderState.stock, wantItem); q > 0; q--) {
    if (evaluateTrade({ ...ctx, ask: { [wantItem]: q } }).ok) return q;
  }
  return 0;
}

/** Daily: refill what she sells toward the usual level; slowly use up surplus goods she took in. */
export function restockTrader(traderState, def) {
  const stock = { ...traderState.stock };
  for (const [id, n] of Object.entries(def.restock)) {
    const typical = def.typical[id] ?? n;
    if ((stock[id] ?? 0) < typical) stock[id] = Math.min(typical, (stock[id] ?? 0) + n);
  }
  for (const id of Object.keys(stock)) {
    const typical = def.typical[id];
    if (!(id in def.restock) && typical !== undefined && stock[id] > typical) stock[id] -= 1;
  }
  return { ...traderState, stock };
}
