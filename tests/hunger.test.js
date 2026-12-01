import { describe, it, expect } from 'vitest';
import rules from '../data/rules.json';
import itemsData from '../data/items.json';
import repairData from '../data/repairs.json';
import { tickHunger, eat, hungerState, canWork, speedMultiplier, spendEnergy } from '../src/systems/hunger/hunger.js';

const H = rules.hunger;
const items = itemsData.items;

describe('hunger', () => {
  it('falls as game time passes', () => {
    expect(tickHunger(50, 100, H)).toBeCloseTo(50 - 100 * H.decayPerMinute, 5);
  });

  it('never drops below zero or rises above max', () => {
    expect(tickHunger(1, 100000, H)).toBe(0);
    expect(eat(95, 'yam_fish_pottage', items, H).hunger).toBe(H.max);
  });

  it('a full day of gathering and repairs without food leaves you hungry', () => {
    const repairs = Object.values(repairData.hut.parts).reduce((s, p) => s + p.hungerCost, 0);
    const gathering = 8 * rules.gather.palm_grove.hungerCost;
    const afterDay = tickHunger(H.start, rules.clock.nightStart - rules.clock.dayStart, H) - repairs - gathering;
    expect(hungerState(afterDay, H).id).toMatch(/hungry|starving/);
  });

  it('eating a dish restores its food value and uses it up', () => {
    const r = eat(20, 'roast_fish', items, H);
    expect(r.ok).toBe(true);
    expect(r.hunger).toBe(20 + items.roast_fish.food);
  });

  it('raw fish and raw yam must be cooked first', () => {
    expect(eat(20, 'fish_tilapia', items, H)).toMatchObject({ ok: false, reason: 'raw', hunger: 20 });
    expect(eat(20, 'yam', items, H)).toMatchObject({ ok: false, reason: 'raw' });
  });

  it('pottage fills you more than a roast fish', () => {
    expect(items.yam_fish_pottage.food).toBeGreaterThan(items.roast_fish.food);
  });

  it('maps hunger to states', () => {
    expect(hungerState(0, H).id).toBe('starving');
    expect(hungerState(10, H).id).toBe('hungry');
    expect(hungerState(40, H).id).toBe('peckish');
    expect(hungerState(90, H).id).toBe('full');
  });

  it('starving slows you down and stops work', () => {
    expect(speedMultiplier(0, H)).toBeLessThan(1);
    expect(speedMultiplier(80, H)).toBe(1);
    expect(canWork(0, H)).toBe(false);
    expect(canWork(H.minToWork - 1, H)).toBe(false);
    expect(canWork(H.minToWork, H)).toBe(true);
  });

  it('labour costs hunger and refuses when too weak', () => {
    expect(spendEnergy(50, 6, H)).toEqual({ ok: true, hunger: 44 });
    expect(spendEnergy(H.minToWork - 1, 2, H)).toMatchObject({ ok: false, reason: 'weak' });
    expect(spendEnergy(H.minToWork + 1, 6, H).hunger).toBe(H.minToWork - 5);
  });
});
