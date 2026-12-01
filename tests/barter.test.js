import { describe, it, expect } from 'vitest';
import itemsData from '../data/items.json';
import barterData from '../data/barter.json';
import {
  scarcityFactor, relationshipFactor, tradeValue, evaluateTrade, applyTrade, quoteMax, restockTrader, createTraderState,
} from '../src/systems/barter/barter.js';

const items = itemsData.items;
const fresh = (id) => createTraderState(barterData.traders[id]);
const ctx = (traderId, extra = {}) => ({
  items, barter: barterData, traderId, traderState: fresh(traderId), season: 'dry',
  relationship: 0, isOpen: true, tradesToday: 0, inventory: {}, ...extra,
});

describe('barter: no money anywhere', () => {
  it('has no currency-like items in the item list', () => {
    const banned = /coin|cowrie|cash|money|price|manilla/i;
    for (const [id, it] of Object.entries(items)) {
      expect(banned.test(id) || banned.test(it.name)).toBe(false);
    }
  });
});

describe('barter: value factors', () => {
  it('scarcity rises when the trader holds little, falls when she holds a lot', () => {
    const cfg = barterData.scarcity;
    expect(scarcityFactor(0, 4, cfg)).toBeGreaterThan(1);
    expect(scarcityFactor(4, 4, cfg)).toBe(1);
    expect(scarcityFactor(12, 4, cfg)).toBeLessThan(1);
  });

  it('scarcity is clamped to the configured range', () => {
    const cfg = barterData.scarcity;
    expect(scarcityFactor(100, 1, cfg)).toBe(cfg.min);
    expect(scarcityFactor(0, 1000, cfg)).toBeLessThanOrEqual(cfg.max);
  });

  it('relationship raises what a trader will credit, up to a cap', () => {
    const cfg = barterData.relationship;
    expect(relationshipFactor(0, cfg)).toBe(1);
    expect(relationshipFactor(40, cfg)).toBeGreaterThan(1);
    expect(relationshipFactor(1000, cfg)).toBe(cfg.max);
  });

  it('value is base x scarcity x season x need x relationship', () => {
    const c = ctx('affiong');
    const v = tradeValue('fish_tilapia', 1, { ...c, side: 'offer' });
    const t = barterData.traders.affiong;
    const expected = items.fish_tilapia.base
      * scarcityFactor(c.traderState.stock.fish_tilapia ?? 0, t.typical.fish_tilapia, barterData.scarcity)
      * barterData.seasons.dry.fish_tilapia
      * t.wants.fish_tilapia
      * 1;
    expect(v).toBeCloseTo(expected, 5);
  });

  it('the same goods are worth different amounts to different traders (no universal price list)', () => {
    const toAffiong = tradeValue('fish_tilapia', 1, { ...ctx('affiong'), side: 'offer' });
    const toNkoyo = tradeValue('fish_tilapia', 1, { ...ctx('nkoyo'), side: 'offer' });
    expect(toAffiong).toBeGreaterThan(toNkoyo * 1.5);
  });

  it('season changes value', () => {
    const dry = tradeValue('yam', 1, { ...ctx('affiong'), side: 'ask' });
    const rainy = tradeValue('yam', 1, { ...ctx('affiong', { season: 'rainy' }), side: 'ask' });
    expect(dry).not.toBeCloseTo(rainy, 3);
  });
});

describe('barter: willingness and stock', () => {
  it('accepts a fair offer', () => {
    const r = evaluateTrade({ ...ctx('affiong', { inventory: { fish_tilapia: 1 } }), offer: { fish_tilapia: 1 }, ask: { leaves: 1 } });
    expect(r.ok).toBe(true);
  });

  it('says "short" when the offer is not enough', () => {
    const r = evaluateTrade({ ...ctx('affiong', { inventory: { wood: 1 } }), offer: { wood: 1 }, ask: { yam: 3 } });
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('short');
  });

  it('refuses items the trader will not take', () => {
    const r = evaluateTrade({ ...ctx('affiong', { inventory: { clay: 5 } }), offer: { clay: 5 }, ask: { leaves: 1 } });
    expect(r.reason).toBe('refuse_item');
  });

  it('cannot ask for more than the trader holds', () => {
    const r = evaluateTrade({ ...ctx('affiong', { inventory: { fish_mudfish: 9 } }), offer: { fish_mudfish: 9 }, ask: { palm_oil: 3 } });
    expect(r.reason).toBe('refuse_stock');
  });

  it('cannot offer what the player does not have', () => {
    const r = evaluateTrade({ ...ctx('affiong', { inventory: {} }), offer: { fish_tilapia: 1 }, ask: { leaves: 1 } });
    expect(r.reason).toBe('missing');
  });

  it('refuses when the stall is closed or she has traded enough today', () => {
    const base = { ...ctx('affiong', { inventory: { fish_tilapia: 1 } }), offer: { fish_tilapia: 1 }, ask: { leaves: 1 } };
    expect(evaluateTrade({ ...base, isOpen: false }).reason).toBe('closed');
    expect(evaluateTrade({ ...base, tradesToday: barterData.traders.affiong.tradesPerDay }).reason).toBe('tired');
  });

  it('a better relationship can turn a short offer into a fair one', () => {
    const deal = { offer: { fish_tilapia: 1 }, ask: { yam: 1 } };
    const stranger = evaluateTrade({ ...ctx('affiong', { inventory: { fish_tilapia: 1 } }), ...deal });
    const friend = evaluateTrade({ ...ctx('affiong', { inventory: { fish_tilapia: 1 }, relationship: 80 }), ...deal });
    expect(friend.ratio).toBeGreaterThan(stranger.ratio);
  });

  it('labour counts as an offer to a trader who wants it, but not to one who refuses it', () => {
    const a = evaluateTrade({ ...ctx('affiong'), offer: { labour: 2 }, ask: { leaves: 1 } });
    expect(a.ok).toBe(true);
    const n = evaluateTrade({ ...ctx('nkoyo'), offer: { labour: 2 }, ask: { leaves: 1 } });
    expect(n.reason).toBe('refuse_item');
  });

  it('labour is capped per trade', () => {
    const r = evaluateTrade({ ...ctx('affiong'), offer: { labour: barterData.labour.maxUnitsPerTrade + 1 }, ask: { leaves: 1 } });
    expect(r.reason).toBe('missing');
  });

  it('marks very generous offers', () => {
    const r = evaluateTrade({ ...ctx('affiong', { inventory: { fish_mudfish: 3 } }), offer: { fish_mudfish: 3 }, ask: { leaves: 1 } });
    expect(r.reason).toBe('generous');
  });
});

describe('barter: applying trades', () => {
  it('moves goods both ways and never creates money', () => {
    const traderState = fresh('affiong');
    const { traderState: t2, inventory } = applyTrade(traderState, { fish_tilapia: 2 }, { fish_tilapia: 1 }, { leaves: 2 });
    expect(inventory).toEqual({ fish_tilapia: 1, leaves: 2 });
    expect(t2.stock.leaves).toBe(traderState.stock.leaves - 2);
    expect(t2.stock.fish_tilapia).toBe(1);
    expect(traderState.stock.leaves).toBe(barterData.traders.affiong.stock.leaves); // original untouched
  });

  it('labour does not enter the trader stock or leave the inventory', () => {
    const { traderState, inventory } = applyTrade(fresh('affiong'), {}, { labour: 2 }, { leaves: 1 });
    expect(traderState.stock.labour).toBeUndefined();
    expect(inventory).toEqual({ leaves: 1 });
  });

  it('a trader who just received fish values more fish less', () => {
    const before = tradeValue('fish_tilapia', 1, { ...ctx('affiong'), side: 'offer' });
    const { traderState } = applyTrade(fresh('affiong'), { fish_tilapia: 4 }, { fish_tilapia: 4 }, { yam: 1 });
    const after = tradeValue('fish_tilapia', 1, { ...ctx('affiong', { traderState }), side: 'offer' });
    expect(after).toBeLessThan(before);
  });

  it('quoteMax finds the largest amount she would give, within her stock', () => {
    const c = ctx('affiong', { inventory: { fish_mudfish: 2 } });
    const q = quoteMax({ ...c, offer: { fish_mudfish: 2 } }, 'leaves');
    expect(q).toBeGreaterThan(0);
    expect(q).toBeLessThanOrEqual(c.traderState.stock.leaves);
    expect(evaluateTrade({ ...c, offer: { fish_mudfish: 2 }, ask: { leaves: q } }).ok).toBe(true);
    if (q < c.traderState.stock.leaves) {
      expect(evaluateTrade({ ...c, offer: { fish_mudfish: 2 }, ask: { leaves: q + 1 } }).ok).toBe(false);
    }
  });

  it('restocks toward the typical level each day without going past it', () => {
    const def = barterData.traders.affiong;
    let s = { stock: { ...def.stock, yam: 0 } };
    s = restockTrader(s, def);
    expect(s.stock.yam).toBe(def.restock.yam);
    for (let i = 0; i < 10; i++) s = restockTrader(s, def);
    expect(s.stock.yam).toBe(def.typical.yam);
  });
});
