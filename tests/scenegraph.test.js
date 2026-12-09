// The video scene graph (data/scenes.json + clips.json): sound structure, clip resolution, preloading,
// and a full play-through of the slice's rules without a browser.
import { describe, it, expect } from 'vitest';
import { existsSync, statSync } from 'node:fs';
import { DATA as D } from '../src/data/index.js';
import clipsFile from '../public/utin_video/clips.json';
import {
  exits, nearestRealClip, resolveClip, likelyClips, validateGraph, allFiles, clipsOf,
} from '../src/systems/scenegraph/scenegraph.js';
import { newSliceState, applyEffects, tryBarter, tryGift, choiceAvailable, heartsFor } from '../src/systems/slice/state.js';

const V = D.video;
const clips = clipsFile.clips;
const root = 'public/utin_video/';

describe('scene graph structure', () => {
  it('is sound: every exit exists, every node reachable, every node can reach the end', () => {
    expect(validateGraph(V, clips)).toEqual([]);
  });

  it('validateGraph catches broken graphs', () => {
    const bad = {
      start: 'a',
      nodes: {
        a: { type: 'clip', clip: 'intro_paddle', next: 'b' },
        b: { type: 'clip', clip: 'no_such_clip', next: 'missing' },
        loop1: { type: 'choice', choices: [{ next: 'loop1' }] },
      },
    };
    const errs = validateGraph(bad, clips).join('\n');
    expect(errs).toMatch(/b -> missing: no such node/);
    expect(errs).toMatch(/clip no_such_clip not in clips.json/);
    expect(errs).toMatch(/loop1: unreachable/);
    expect(errs).toMatch(/a: can never reach an end/);
  });

  it('plays the slice in the requested order on the success path', () => {
    const order = [];
    let id = V.start;
    const pick = (n) => n.success ?? n.next ?? n.choices?.[0]?.next;
    while (id && order.length < 40) {
      order.push(id);
      if (V.nodes[id].type === 'end') break;
      id = pick(V.nodes[id]);
    }
    expect(order).toEqual([
      'title', 'intro', 'arrival', 'village', 'fishing', 'fish_haul', 'market_walk', 'market', 'market_ok',
      'hair', 'nightfall', 'wrestle_1', 'wrestle_2', 'wrestle_win', 'ini_fire', 'fire_talk', 'end',
    ]);
  });

  it('failure branches go where the brief says', () => {
    expect(V.nodes.fishing.fail).toBe('fish_fail');
    expect(V.nodes.fish_fail.clip).toBe('fish_cast_fail');
    expect(V.nodes.wrestle_1.loop).toBe('wrestle_grapple_loop');
    expect(V.nodes.wrestle_1.qte.kind).toBe('sequence');
    expect(V.nodes.wrestle_1.fail).toBe('wrestle_lose');
    expect(V.nodes.wrestle_2.fail).toBe('wrestle_lose');
    expect(V.nodes.fishing.qte.kind).toBe('timing');
    expect(V.nodes.hair.action).toMatchObject({ kind: 'rhythm' });
    expect(V.nodes.hair.action.beats).toHaveLength(3);
    expect(V.nodes.nightfall.action.kind).toBe('hold');
  });

  it('exits lists next, success, choices and fail (most likely first, no repeats)', () => {
    expect(exits({ success: 'a', fail: 'b' })).toEqual(['a', 'b']);
    expect(exits({ choices: [{ next: 'x', refused: 'y' }, { next: 'x' }] })).toEqual(['x', 'y']);
    expect(exits(null)).toEqual([]);
  });
});

describe('clips', () => {
  it('every real clip file and poster exists on disk', () => {
    for (const [id, c] of Object.entries(clips)) {
      if (!c.file) continue;
      expect(existsSync(root + c.file), c.file).toBe(true);
      expect(existsSync(`${root}posters/${id}.jpg`), id).toBe(true);
    }
    expect(existsSync(root + V.title.image), V.title.image).toBe(true);
  });

  it('a real clip resolves to itself', () => {
    const r = resolveClip('wrestle_grapple_loop', clips, V.fallbacks);
    expect(r).toMatchObject({ src: 'video/wrestle_grapple_loop.mp4', loop: true, placeholder: false, from: 0, to: null });
  });

  it('a placeholder plays its fallback range and then a card', () => {
    const r = resolveClip('fish_cast_fail', clips, V.fallbacks);
    expect(r).toMatchObject({ src: 'video/fish_cast_success.mp4', from: 0, to: 2.5, card: 'The fish got away', placeholder: true, loop: false });
  });

  it('a placeholder standing in with a looping clip plays it once, not forever', () => {
    const r = resolveClip('wrestle_win', clips, V.fallbacks);
    expect(r.loop).toBe(false);
    expect(r.to).toBe(clips.wrestle_grapple_loop.dur);
  });

  it('without an explicit fallback, a placeholder uses the nearest real clip by name', () => {
    expect(nearestRealClip('market_trade_refused', clips)).toBe('market_trade_success');
    expect(nearestRealClip('wrestle_win', clips)).toMatch(/^wrestle_/);
    expect(nearestRealClip('zzz_unknown', clips)).toBe(null);
    const r = resolveClip('market_trade_refused', clips, {});
    expect(r).toMatchObject({ src: 'video/market_trade_success.mp4', placeholder: true });
    expect(r.card).toBe(clips.market_trade_refused.role);
  });

  it('every placeholder the slice can reach has a real clip to fall back to', () => {
    for (const n of Object.values(V.nodes)) for (const c of clipsOf(n)) expect(() => resolveClip(c, clips, V.fallbacks)).not.toThrow();
  });
});

describe('preloading', () => {
  it('from the title, only the intro is needed first', () => {
    expect(likelyClips(V, clips, 'title', { depth: 1 })).toEqual(['video/intro_paddle.mp4']);
  });

  it('looks ahead along the likely path, success before fail', () => {
    const f = likelyClips(V, clips, 'fishing', { depth: 1 });
    expect(f[0]).toBe('video/fish_cast_success.mp4');
    expect(f).toHaveLength(1); // the fail placeholder maps to the same file
    const w = likelyClips(V, clips, 'nightfall', { depth: 2 });
    expect(w[0]).toBe('video/wrestle_grapple_loop.mp4');
    expect(w).toContain('video/wrestle_lose.mp4');
  });

  it('never preloads more than max files', () => {
    expect(likelyClips(V, clips, 'intro', { depth: 6, max: 2 }).length).toBeLessThanOrEqual(2);
  });

  it('first load stays under ~5 MB: title image + first clip', () => {
    const first = statSync(root + V.title.image).size + statSync(root + clips.intro_paddle.file).size;
    expect(first).toBeLessThan(3 * 1024 * 1024); // leaves room for code, fonts and the walking scene
  });

  it('every file the graph can play is a real clip', () => {
    for (const f of allFiles(V, clips)) expect(existsSync(root + f), f).toBe(true);
  });
});

describe('content of the slice follows the hard rules', () => {
  const lineIds = () => Object.values(V.nodes).flatMap((n) => [
    ...(n.say ?? []), ...(n.after ?? []),
    ...(n.choices ?? []).flatMap((c) => [c.reply, ...Object.values(c.replies ?? {})]),
    ...Object.values(n.idle ?? {}),
  ]).filter(Boolean);

  it('every line exists and NPC lines keep Efik pending', () => {
    for (const id of lineIds()) {
      const l = D.dialogue.lines[id];
      expect(l, id).toBeDefined();
      if (!l.narration) expect(l).toMatchObject({ efik: null, status: 'needs-verification' });
    }
    for (const n of Object.values(V.nodes)) for (const t of n.tasks ?? []) if (t.conversation) expect(D.dialogue.conversations[t.conversation]).toBeDefined();
  });

  it('people, items and traders named in the graph exist', () => {
    for (const n of Object.values(V.nodes)) {
      for (const p of n.people ?? []) expect(D.npcs[p], p).toBeDefined();
      if (n.hearts) expect(D.npcs[n.hearts]).toBeDefined();
      for (const c of n.choices ?? []) {
        if (c.barter) {
          expect(D.barter.traders[c.barter.trader]).toBeDefined();
          for (const id of [...Object.keys(c.barter.offer), ...Object.keys(c.barter.ask)]) expect(D.items[id], id).toBeDefined();
        }
        if (c.gift) expect(D.items[c.gift.item]).toBeDefined();
      }
      for (const e of [n.effects, ...Object.values(n.actionEffects ?? {})].filter(Boolean)) {
        for (const id of Object.keys({ ...e.gain, ...e.lose })) expect(D.items[id], id).toBeDefined();
      }
    }
    for (const id of Object.keys(V.player.inventory)) expect(D.items[id], id).toBeDefined();
  });

  it('explore targets are real hotspots in the painting', () => {
    const def = D.scenes[V.nodes.village.painting];
    for (const t of V.nodes.village.tasks) if (t.go) expect(def.hotspots[t.go], t.go).toBeDefined();
    for (const p of V.nodes.village.people) expect(def.people[p], p).toBeDefined();
  });
});

describe('slice rules', () => {
  it('the market trade: one smoked fish for two yams, through the barter rules', () => {
    let s = newSliceState(V, D);
    const choice = V.nodes.market.choices[0];
    expect(choiceAvailable(s, choice)).toBe(true);
    const before = { ...s.inventory };
    const r = tryBarter(s, choice.barter, D, V.season);
    expect(r.ok).toBe(true);
    s = r.state;
    expect(s.inventory.fish_smoked).toBe(before.fish_smoked - 1);
    expect(s.inventory.yam ?? 0).toBe((before.yam ?? 0) + 2);
    expect(r.toasts.map((t) => t.text)).toEqual(['−1 Smoked fish', '+2 Yam']);
  });

  it('the trader can refuse: no fish, nothing moves', () => {
    const s = { ...newSliceState(V, D), inventory: {} };
    const r = tryBarter(s, V.nodes.market.choices[0].barter, D, V.season);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('missing');
    expect(r.state).toBe(s);
  });

  it('effects add and remove items, never below zero', () => {
    const s = newSliceState(V, D);
    const a = applyEffects(s, { gain: { fish_tilapia: 3 } }, D);
    expect(a.state.inventory.fish_tilapia).toBe(3);
    const b = applyEffects(a.state, { lose: { fish_tilapia: 9 } }, D);
    expect(b.state.inventory.fish_tilapia).toBeUndefined();
    expect(b.toasts[0].text).toBe('−3 Tilapia');
  });

  it('a gift needs the item, and she decides', () => {
    let s = newSliceState(V, D);
    const gift = V.nodes.fire_talk.choices.find((c) => c.gift);
    expect(choiceAvailable(s, gift)).toBe(false); // no yam yet
    s = applyEffects(s, { gain: { yam: 2 } }, D).state;
    expect(choiceAvailable(s, gift)).toBe(true);
    const r1 = tryGift(s, gift.gift, D);
    expect(r1.accepted).toBe(true);
    expect(gift.replies[r1.reason]).toBeDefined();
    const r2 = tryGift(r1.state, gift.gift, D); // a second gift the same day
    expect(r2.accepted).toBe(false);
    expect(r2.reason).toBe('already');
    expect(gift.replies[r2.reason]).toBeDefined();
  });

  it('hearts are points in halves, capped', () => {
    const h = V.hearts;
    expect(heartsFor(0, h)).toBe(0);
    expect(heartsFor(10, h)).toBe(1);
    expect(heartsFor(16, h)).toBe(1.5);
    expect(heartsFor(1000, h)).toBe(h.max);
  });

  it('a whole run on the success path ends with fish traded, yams in the bag and a warmer friendship', () => {
    let s = newSliceState(V, D);
    s = applyEffects(s, V.nodes.fish_haul.actionEffects.success, D).state;
    s = tryBarter(s, V.nodes.market.choices[0].barter, D, V.season).state;
    s = applyEffects(s, V.nodes.wrestle_win.effects, D).state;
    s = applyEffects(s, V.nodes.fire_talk.choices[0].effects, D).state;
    expect(s.inventory).toMatchObject({ fish_smoked: 1, yam: 2, fish_tilapia: 3 });
    expect(s.results.wrestling).toBe('won');
    expect(s.relationships.nkoyo).toBeGreaterThan(V.player.relationships.nkoyo);
  });
});
