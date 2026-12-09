// Plays Chapter One end to end through the game model, the same actions the UI calls.
import { describe, it, expect } from 'vitest';
import { DATA as D } from '../src/data/index.js';
import * as G from '../src/state/game.js';
import { makeRng } from '../src/systems/rng.js';

const hit = { hit: true, quality: 0.9 };

function startChapter() {
  const s = G.newGame(D);
  G.runConversation(s, D, D.quests.chapters.homecoming.scripted.arrivalConversation);
  G.runConversation(s, D, D.quests.chapters.homecoming.scripted.compoundConversation);
  return s;
}

describe('Chapter One: The Homecoming', () => {
  it('starts on the river with only "Come home" active', () => {
    const s = G.newGame(D);
    expect(s.quests.status.come_home).toBe('active');
    expect(G.npcEntry(s, D, 'okon').place).toBe('riverbank');
  });

  it('the uncle walks you to the compound, then returns to his own day', () => {
    const s = G.newGame(D);
    G.runConversation(s, D, 'arrival');
    expect(G.npcEntry(s, D, 'okon')).toMatchObject({ place: 'player_hut', escort: true });
    G.runConversation(s, D, 'okon_compound');
    expect(G.npcEntry(s, D, 'okon').escort).toBeFalsy();
    expect(s.quests.status.repair_hut).toBe('active');
  });

  it('can be played start to finish', () => {
    const s = startChapter();
    const rng = makeRng(7);

    // Mother: yams + pottage recipe
    G.talk(s, D, 'ekanem');
    expect(s.inventory.yam).toBe(2);
    expect(s.recipesKnown).toContain('yam_fish_pottage');

    // Materials and repairs
    for (let i = 0; i < 2; i++) expect(G.gather(s, D, 'palm_grove').ok).toBe(true);
    for (let i = 0; i < 3; i++) expect(G.gather(s, D, 'clay_bank').ok).toBe(true);
    for (let i = 0; i < 3; i++) expect(G.gather(s, D, 'forest_edge').ok).toBe(true);
    expect(s.quests.status.collect_firewood).toBe('done');

    for (const part of Object.keys(D.repairs.hut.parts)) {
      expect(G.repairStart(s, D, part).ok).toBe(true);
      for (let i = 0; i < D.repairs.hut.parts[part].work; i++) {
        const r = G.repairWork(s, D, part);
        if (!r.ok) { // too hungry: cook and eat a yam, then carry on
          expect(G.cookRecipe(s, D, 'roast_yam').ok).toBe(true);
          G.eatItem(s, D, 'roast_yam');
          i--;
        }
      }
    }
    expect(s.flags.hut_repaired).toBe(true);
    expect(s.quests.status.repair_hut).toBe('done');

    // Fishing: locked until Bassey teaches
    expect(G.fishCast(s, D, hit, rng).reason).toBe('locked');
    G.talk(s, D, 'bassey');
    let r = G.fishCast(s, D, hit, rng);
    expect(r.caught).toBeTruthy();
    G.fishCast(s, D, hit, rng);
    expect(s.quests.status.catch_dinner).toBe('done');

    // Cook and eat your own fish
    r = G.cookRecipe(s, D, 'roast_fish');
    expect(r.ok).toBe(true);
    G.eatItem(s, D, 'roast_fish');
    expect(s.quests.status.cook_dinner).toBe('done');

    // Elder, market, barter
    G.talk(s, D, 'asuquo');
    G.talk(s, D, 'affiong');
    const fish = Object.keys(s.inventory).find((id) => D.items[id].category === 'fish');
    r = G.trade(s, D, 'affiong', { [fish]: 1 }, { leaves: 1 });
    expect(r.ok).toBe(true);
    expect(s.quests.status.first_trade).toBe('done');

    // Nkoyo
    G.talk(s, D, 'nkoyo');
    expect(s.quests.status.moonlight).toBe('active');

    // Night: the gathering
    expect(G.attendGathering(s, D).ok).toBe(false); // not yet night
    s.minutes = D.festivals.moonlight.from + 10;
    r = G.attendGathering(s, D);
    expect(r.ok).toBe(true);
    expect(r.plan.vignettes.length).toBeGreaterThan(0);
    G.gatheringActivity(s, D, 'tale');
    G.gatheringActivity(s, D, 'watch');

    expect(s.quests.status.moonlight).toBe('done');
    expect(s.chapterComplete).toBe(true);
  });

  it('the gathering happens without the player and is talked about next morning', () => {
    const s = startChapter();
    s.minutes = 1200;
    G.sleep(s, D);
    expect(s.day).toBe(2);
    const ids = s.news.map((n) => n.id);
    expect(ids).toContain('news.missed');
    expect(ids).toContain('news.wrestle');
  });

  it('sleeping under a broken roof costs more', () => {
    const a = startChapter(); a.minutes = 1200; a.hunger = 50; G.sleep(a, D);
    const b = startChapter(); b.minutes = 1200; b.hunger = 50;
    b.hut.parts.roof.done = true; G.sleep(b, D);
    expect(b.hunger).toBeGreaterThan(a.hunger);
  });

  it('staying up too late makes you collapse into the next day', () => {
    const s = startChapter();
    s.minutes = D.rules.clock.collapseAt - 5;
    G.advanceTime(s, D, 10);
    expect(s.day).toBe(2);
    expect(s.minutes).toBe(D.rules.clock.dayStart);
  });

  it('traders are only open at their stalls, by schedule', () => {
    const s = startChapter();
    s.minutes = 700;
    expect(G.traderOpen(s, D, 'affiong')).toBe(true);
    s.minutes = 1300;
    expect(G.trade(s, D, 'affiong', { labour: 1 }, { leaves: 1 }).reason).toBe('closed');
  });

  it('labour as barter costs time and hunger', () => {
    const s = startChapter();
    s.minutes = 700; s.hunger = 60;
    const r = G.trade(s, D, 'affiong', { labour: 2 }, { leaves: 1 });
    expect(r.ok).toBe(true);
    expect(s.minutes).toBeGreaterThan(700);
    expect(s.hunger).toBeLessThan(60);
  });

  it('a starving player is fed by their mother once a day', () => {
    const s = startChapter();
    G.talk(s, D, 'ekanem');
    s.hunger = 3;
    G.talk(s, D, 'ekanem');
    expect(s.inventory.roast_yam).toBe(1);
    G.talk(s, D, 'ekanem');
    expect(s.inventory.roast_yam).toBe(1);
  });

  it('Nkoyo can refuse a gift while busy weaving', () => {
    const s = startChapter();
    s.inventory.leaves = 1;
    s.minutes = 900; // weaving with Ekaette
    const r = G.gift(s, D, 'nkoyo', 'leaves');
    expect(r).toMatchObject({ ok: false, reason: 'busy' });
    expect(s.inventory.leaves).toBe(1);
  });
});
