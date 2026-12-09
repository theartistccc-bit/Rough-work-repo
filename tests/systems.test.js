import { describe, it, expect } from 'vitest';
import { DATA as D } from '../src/data/index.js';
import { phaseOf, darkness, isNight } from '../src/systems/clock/clock.js';
import { castParams, stepMarker, resolveCast, pickFish } from '../src/systems/fishing/fishing.js';
import { resolveIngredients, cook, fireStep, newFire, fireQuality } from '../src/systems/cooking/cooking.js';
import { initQuests, updateQuests } from '../src/systems/quests/quests.js';
import { whereIs, presentAt, entryAt } from '../src/systems/npc/schedule.js';
import { offerGift, stageOf } from '../src/systems/relationships/relationships.js';
import { planGathering, resolveWrestle, wrestleStep } from '../src/systems/gathering/gathering.js';
import { displayLine, chooseTalk, fill } from '../src/systems/dialogue/dialogue.js';
import { saveGame, loadGame, SAVE_KEY } from '../src/systems/save/save.js';
import { usableSymbols, symbolMeaning } from '../src/systems/symbols/symbols.js';
import { makeRng } from '../src/systems/rng.js';

const C = D.rules.clock;

describe('clock', () => {
  it('moves through morning, afternoon, evening, night', () => {
    expect(phaseOf(C.dayStart, C)).toBe('morning');
    expect(phaseOf(800, C)).toBe('afternoon');
    expect(phaseOf(C.eveningStart + 1, C)).toBe('evening');
    expect(phaseOf(C.nightStart, C)).toBe('night');
    expect(isNight(1400, C)).toBe(true);
  });
  it('darkness fades in during the evening', () => {
    expect(darkness(700, C)).toBe(0);
    const mid = darkness((C.eveningStart + C.nightStart) / 2, C);
    expect(mid).toBeGreaterThan(0); expect(mid).toBeLessThan(1);
    expect(darkness(C.nightStart + 10, C)).toBe(1);
  });
});

describe('fishing', () => {
  const F = D.fishing;
  it('skill widens the green zone, within the cap', () => {
    const r = makeRng(1);
    expect(castParams(5, F, r).zoneWidth).toBeGreaterThan(castParams(0, F, r).zoneWidth);
    expect(castParams(99, F, r).zoneWidth).toBe(F.bar.maxZone);
  });
  it('the marker bounces inside 0..100', () => {
    let s = { pos: 95, dir: 1 };
    s = stepMarker(s.pos, s.dir, 100, 0.1);
    expect(s.pos).toBeLessThanOrEqual(100); expect(s.dir).toBe(-1);
    s = stepMarker(3, -1, 100, 0.1);
    expect(s.pos).toBeGreaterThanOrEqual(0); expect(s.dir).toBe(1);
  });
  it('hits only inside the zone, best in the centre', () => {
    const p = { zoneStart: 40, zoneWidth: 20 };
    expect(resolveCast(p, 39).hit).toBe(false);
    expect(resolveCast(p, 50).quality).toBe(1);
    expect(resolveCast(p, 58).quality).toBeLessThan(0.5);
  });
  it('mudfish only bite at the right time of day', () => {
    const r = makeRng(3);
    for (let i = 0; i < 50; i++) expect(pickFish(F, 'afternoon', 0.5, r)).not.toBe('fish_mudfish');
  });
});

describe('cooking', () => {
  const R = D.recipes.recipes;
  it('a category ingredient takes any fish', () => {
    const r = resolveIngredients(R.roast_fish, { fish_mullet: 1, wood: 1 }, D.items);
    expect(r.ok).toBe(true); expect(r.cost).toEqual({ fish_mullet: 1, wood: 1 });
  });
  it('reports missing ingredients and tools', () => {
    const r = resolveIngredients(R.yam_fish_pottage, { yam: 1, wood: 1 }, D.items);
    expect(r.ok).toBe(false);
    expect(r.missing.map((m) => m.category ?? m.item).sort()).toEqual(['clay_pot', 'fish']);
  });
  it('cooking turns ingredients into a dish and keeps the pot', () => {
    const r = cook(R.yam_fish_pottage, { yam: 1, wood: 2, fish_tilapia: 1, clay_pot: 1 }, D.items);
    expect(r.inventory).toEqual({ wood: 1, clay_pot: 1, yam_fish_pottage: 1 });
    expect(r.usedFish).toBe(true);
  });
  it('fire: holding in the zone long enough succeeds; never fanning fails', () => {
    const cfg = D.recipes.fire;
    let s = { ...newFire(), heat: 60 };
    for (let i = 0; i < 100 && !s.done; i++) s = fireStep(s, s.heat < 60, 0.05, cfg);
    expect(s.success).toBe(true);
    expect(fireQuality(s, cfg)).toBeGreaterThan(0);
    let f = newFire();
    for (let i = 0; i < 400 && !f.done; i++) f = fireStep(f, false, 0.05, cfg);
    expect(f.success).toBe(false);
  });
});

describe('quests', () => {
  const ch = D.quests.chapters.homecoming;
  const defs = D.quests.quests;
  it('only quests with no requirements start active', () => {
    const q = initQuests(defs, ch);
    expect(q.status.come_home).toBe('active');
    expect(q.status.repair_hut).toBe('locked');
  });
  it('completing one unlocks the next, in a cascade', () => {
    const q = initQuests(defs, ch);
    const r = updateQuests(q, defs, { flags: { arrived: true, compound_given: true }, counters: {}, talked: {} });
    expect(r.completed).toEqual(expect.arrayContaining(['come_home', 'follow_uncle']));
    expect(r.state.status.repair_hut).toBe('active');
    expect(r.state.status.moonlight).toBe('locked');
  });
  it('every quest in the chapter exists and every requirement is a real quest', () => {
    for (const id of ch.quests) {
      expect(defs[id]).toBeDefined();
      for (const req of defs[id].requires) expect(defs[req]).toBeDefined();
    }
  });
});

describe('the village lives without the player', () => {
  it('NPCs follow their schedules from the clock alone', () => {
    const bassey = D.npcs.bassey;
    expect(whereIs(bassey, 400, D.world.places).place).toBe('dock');
    expect(whereIs(bassey, 1200, D.world.places).place).toBe('square');
    expect(presentAt(D.npcs, 'square', 1250)).toEqual(expect.arrayContaining(['nkoyo', 'bassey', 'asuquo']));
  });
  it('every schedule covers the whole day with no gaps', () => {
    for (const [id, n] of Object.entries(D.npcs)) {
      for (let m = 0; m < C.collapseAt; m += 10) {
        const e = n.schedule.find((x) => m >= x.from && m < x.to);
        expect(e, `${id} at ${m}`).toBeDefined();
        expect(D.world.places[e.place], `${id} place ${e.place}`).toBeDefined();
      }
    }
  });
  it('NPC wrestling resolves on its own, and either side can win', () => {
    const winners = new Set();
    for (let d = 1; d < 40; d++) winners.add(resolveWrestle('bassey', 'etim', null, makeRng(d)).winner);
    expect(winners).toEqual(new Set(['bassey', 'etim']));
  });
  it('gatherings differ from night to night', () => {
    const cfg = D.festivals.moonlight;
    const present = Object.keys(D.npcs);
    const featured = new Set();
    for (let d = 1; d < 20; d++) featured.add(planGathering({ day: d, cfg, present, companionPoints: 20, relStages: D.relationships.stages }).featured);
    expect(featured.size).toBeGreaterThan(1);
  });
  it('wrestling mash: pressing wins, idling loses', () => {
    const cfg = D.festivals.moonlight.wrestling;
    let s = { me: 50 };
    for (let i = 0; i < 200 && !s.done; i++) s = wrestleStep(s, 1, 0.05, cfg, 7);
    expect(s.won).toBe(true);
    s = { me: 50 };
    for (let i = 0; i < 200 && !s.done; i++) s = wrestleStep(s, 0, 0.05, cfg, 7);
    expect(s.won).toBe(false);
  });
});

describe('Nkoyo has agency', () => {
  const nkoyo = D.npcs.nkoyo;
  const base = { npc: nkoyo, points: 20, activity: 'fetching water', giftsToday: 0, items: D.items, rules: D.relationships };
  it('refuses gifts while busy', () => {
    expect(offerGift({ ...base, activity: 'weaving with Ekaette', itemId: 'leaves' })).toMatchObject({ accepted: false, reason: 'busy' });
  });
  it('refuses things she dislikes', () => {
    expect(offerGift({ ...base, itemId: 'clay' })).toMatchObject({ accepted: false, reason: 'dislike' });
  });
  it('refuses a second gift on the same day', () => {
    expect(offerGift({ ...base, giftsToday: 1, itemId: 'leaves' }).reason).toBe('already');
  });
  it('refuses something too valuable from a near-stranger', () => {
    expect(offerGift({ ...base, points: 2, itemId: 'raffia_mat' }).reason).toBe('toomuch');
  });
  it('likes some things more than others', () => {
    expect(offerGift({ ...base, itemId: 'leaves' }).delta).toBeGreaterThan(offerGift({ ...base, itemId: 'yam' }).delta);
  });
  it('relationship stages run from strangers to marriage', () => {
    const st = D.relationships.stages;
    expect(stageOf(0, st).label).toBe('Strangers');
    expect(stageOf(35, st).label).toBe('Friendship');
    expect(st[st.length - 1].label).toBe('Marriage');
  });
});

describe('dialogue', () => {
  it('shows the English subtitle when Efik is missing', () => {
    const l = displayLine(D.dialogue, 'ekanem.first.1');
    expect(l.text).toBe(D.dialogue.lines['ekanem.first.1'].en);
    expect(l.efikPending).toBe(true);
  });
  it('shows Efik with an English subtitle only once a line is verified', () => {
    const fake = { lines: { x: { speaker: 'ekanem', efik: 'EFIK', en: 'English', status: 'verified' }, y: { speaker: 'ekanem', efik: 'EFIK', en: 'English', status: 'needs-verification' } } };
    expect(displayLine(fake, 'x')).toMatchObject({ text: 'EFIK', subtitle: 'English' });
    expect(displayLine(fake, 'y')).toMatchObject({ text: 'English', subtitle: null });
  });
  it('fills in names', () => {
    expect(fill('{a} threw {b}', { a: 'Etim', b: 'Bassey' })).toBe('Etim threw Bassey');
  });
  it('first meeting plays the first conversation; later, idle lines by activity', () => {
    expect(chooseTalk(D.dialogue, 'nkoyo', { talkedBefore: false, activity: 'fetching water' }).conversation).toBe('ini_first');
    expect(chooseTalk(D.dialogue, 'nkoyo', { talkedBefore: true, activity: 'weaving with Ekaette' }).line).toBe('nkoyo.idle.busy');
  });
  it('your mother feeds you if you are starving, once a day', () => {
    expect(chooseTalk(D.dialogue, 'ekanem', { talkedBefore: true, hunger: 5, fedToday: false }).conversation).toBe('ekanem_feed');
    expect(chooseTalk(D.dialogue, 'ekanem', { talkedBefore: true, hunger: 5, fedToday: true }).line).toBeDefined();
  });
});

describe('save', () => {
  const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
  it('round-trips state', () => {
    const s = mem();
    expect(saveGame({ day: 3 }, s)).toBe(true);
    expect(loadGame(s)).toEqual({ day: 3 });
  });
  it('never throws when storage is broken or missing', () => {
    const bad = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('quota'); } };
    expect(saveGame({ day: 1 }, bad)).toBe(false);
    expect(loadGame(bad)).toBe(null);
    expect(loadGame(null)).toBe(null);
  });
  it('ignores corrupt saves', () => {
    const s = mem(); s.setItem(SAVE_KEY, '{not json');
    expect(loadGame(s)).toBe(null);
  });
});

describe('Nsibidi symbols', () => {
  it('only verified, unrestricted symbols are usable', () => {
    const data = { symbols: [{ id: 'a', verified: true }, { id: 'b', verified: false }, { id: 'c', verified: true, restricted: true }] };
    expect(usableSymbols(data).map((s) => s.id)).toEqual(['a']);
  });
  it('"Unexplained" is an allowed meaning', () => {
    expect(symbolMeaning({ verified: true })).toBe('Unexplained');
  });
});
