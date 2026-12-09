// The painted presentation demo: walk areas, the hair-compound timing, and a full scripted playthrough.
import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { DATA as D } from '../src/data/index.js';
import * as G from '../src/state/game.js';
import manifest from '../assets/manifest.json';
import { inside, nearestInside, findPath, buildNav, segmentClear, depthScale, areaFrom } from '../src/systems/walk/walkarea.js';
import { braidBeats, judgePress, missedBeats, braidResult } from '../src/systems/hair/braid.js';
import { Director, presentIn } from '../src/systems/demo/director.js';

const square = { polys: [[[0, 0], [100, 0], [100, 100], [0, 100]]], holes: [[[40, 20], [60, 20], [60, 100], [40, 100]]] };

describe('walk areas', () => {
  it('holes are not walkable', () => {
    expect(inside(square, [10, 50])).toBe(true);
    expect(inside(square, [50, 50])).toBe(false);
    expect(inside(square, [150, 50])).toBe(false);
  });

  it('a click outside lands on the nearest walkable ground', () => {
    const p = nearestInside(square, [50, 60]);
    expect(inside(square, p)).toBe(true);
    expect(Math.abs(p[0] - 50)).toBeLessThan(16);
  });

  it('paths go around a wall, never through it', () => {
    const nav = buildNav(square);
    const path = findPath(nav, [10, 80], [90, 80]);
    let prev = [10, 80];
    for (const p of path) { expect(segmentClear(square, prev, p)).toBe(true); prev = p; }
    expect(path.at(-1)).toEqual([90, 80]);
    expect(Math.min(...path.map((p) => p[1]))).toBeLessThan(20); // went over the top of the wall
  });

  it('people are smaller further back', () => {
    const d = { y0: 300, s0: 0.1, y1: 700, s1: 0.5 };
    expect(depthScale(d, 300)).toBeCloseTo(0.1);
    expect(depthScale(d, 500)).toBeCloseTo(0.3);
    expect(depthScale(d, 900)).toBeCloseTo(0.5);
  });

  it('every walkable scene has its spawn, people and hotspot approaches on walkable ground', () => {
    for (const [id, sc] of Object.entries(D.scenes)) {
      if (!sc.walk) continue;
      const area = areaFrom(sc.walk);
      const pts = [...Object.values(sc.people ?? {}), ...Object.values(sc.nightPeople ?? {}), ...Object.values(sc.hotspots ?? {}).map((h) => h.approach)];
      if (sc.player?.at) pts.push(sc.player.at);
      for (const p of pts) expect(inside(area, p), `${id} ${p}`).toBe(true);
    }
  });
});

describe('hair compound timing', () => {
  const cfg = D.demo.minigames.braid;
  it('beats are spaced within the configured gaps', () => {
    const b = braidBeats(cfg, 7);
    expect(b).toHaveLength(cfg.beats);
    for (let i = 1; i < b.length; i++) {
      expect(b[i] - b[i - 1]).toBeGreaterThanOrEqual(cfg.gapMin);
      expect(b[i] - b[i - 1]).toBeLessThanOrEqual(cfg.gapMax);
    }
  });
  it('a press counts only inside the window, once per beat', () => {
    const beats = [2, 4];
    const taken = [];
    const a = judgePress(beats, taken, 2.1, 0.4);
    expect(a).toMatchObject({ hit: true, beat: 0 });
    taken[a.beat] = true;
    expect(judgePress(beats, taken, 2.2, 0.4).hit).toBe(false);
    expect(judgePress(beats, taken, 3.0, 0.4).hit).toBe(false);
    expect(missedBeats(beats, taken, 4.5, 0.4)).toEqual([1]);
  });
  it('grades', () => {
    expect(braidResult(5, 5, cfg).grade).toBe('smooth');
    expect(braidResult(2, 5, cfg).grade).toBe('fine');
    expect(braidResult(0, 5, cfg).grade).toBe('clumsy');
  });
});

describe('painted art is wired by name', () => {
  it('every scene painting, sprite and portrait is in the manifest and on disk', () => {
    const keys = new Set();
    for (const sc of Object.values(D.scenes)) { keys.add(sc.bg); if (sc.night) keys.add(sc.night); for (const p of sc.props ?? []) keys.add(p.key); }
    for (const n of Object.values(D.npcs)) if (n.art) { keys.add(n.art.sprite); keys.add(n.art.portrait); }
    keys.add(D.playerArt.sprite); keys.add(D.playerArt.portrait);
    for (const k of keys) {
      expect(manifest.painted[k], k).toBeTruthy();
      expect(existsSync(`assets/${manifest.painted[k]}`), k).toBe(true);
    }
  });
});

/** Plays the demo with a scripted "player". */
function fakeAdapter({ pick = 0, castHit = true, braidHits = 5, wrestleWin = true } = {}) {
  let adapter = null;
  const seen = { scenes: [], lines: [], objectives: [], ended: false, trades: [] };
  const id = (l) => (typeof l === 'string' ? l : l.id);
  adapter = {
    seen,
    scene: async (s, o) => { seen.scenes.push({ s, present: o.present }); },
    refreshPeople: async () => {},
    say: async (lines) => { for (const l of lines) { expect(D.dialogue.lines[id(l)], id(l)).toBeTruthy(); seen.lines.push(id(l)); } },
    choose: async (who, lines) => { for (const l of lines) expect(D.dialogue.lines[l], l).toBeTruthy(); return Math.min(pick, lines.length - 1); },
    objective: async (o) => { seen.objectives.push(o.text); },
    walk: async () => {}, cinematic: async () => {}, wait: async () => {},
    fishCast: async () => ({ hit: castHit, quality: 0.9 }),
    fishResult: async () => {},
    barter: async (trader, { propose }) => {
      // offer every fish in the basket for one yam
      const offer = Object.fromEntries(Object.entries(adapter.state.inventory).filter(([i, n]) => n > 0 && D.items[i].category === 'fish'));
      const r = propose(offer, { yam: 1 });
      seen.trades.push(r.reason);
      return r.ok;
    },
    giveUpBarter: () => seen.trades.length > 4,
    giftShown: async () => {},
    braid: async (cfg) => ({ hits: braidHits, total: cfg.beats }),
    npcBout: async () => {},
    wrestle: async () => wrestleWin,
    nightfall: async () => {},
    end: async () => { seen.ended = true; },
  };
  return adapter;
}

describe('the presentation demo plays from start to end', () => {
  it('with a player who catches fish, trades and wins', async () => {
    const state = G.newGame(D);
    const adapter = fakeAdapter();
    adapter.state = state;
    await new Director({ D, state, script: D.demo, adapter, rng: () => 0.1 }).run();
    expect(adapter.seen.ended).toBe(true);
    expect(adapter.seen.scenes.map((s) => s.s)).toEqual(['creek', 'village', 'creek', 'market', 'hair', 'village', 'square']);
    expect(state.flags.fishing_learned).toBe(true);
    expect(state.counters.trades).toBeGreaterThanOrEqual(1);
    expect(state.relationships.nkoyo).toBeGreaterThan(10);
    expect(state.gathering.attendedDay).toBe(1);
  });

  it('with a player who misses every cast: a friend helps, the demo still finishes', async () => {
    const state = G.newGame(D);
    const adapter = fakeAdapter({ castHit: false, braidHits: 0, wrestleWin: false, pick: 1 });
    adapter.state = state;
    await new Director({ D, state, script: D.demo, adapter }).run();
    expect(adapter.seen.ended).toBe(true);
    expect(adapter.seen.lines).toContain('demo.bassey.help');
  });

  it('can start part-way: earlier scenes are played instantly, with the same rules', async () => {
    const { fastAdapter } = await import('../src/systems/demo/fastForward.js');
    const state = G.newGame(D);
    const adapter = fakeAdapter();
    adapter.state = state;
    await new Director({ D, state, script: D.demo, adapter }).run({ fromScene: 4, fast: fastAdapter(D, state) });
    expect(adapter.seen.scenes.map((s) => s.s)).toEqual(['hair', 'village', 'square']);
    expect(state.flags.fishing_learned).toBe(true);
    expect(state.counters.trades).toBeGreaterThanOrEqual(1);
    expect(adapter.seen.ended).toBe(true);
  });

  it('who appears in each painting comes from their schedules', () => {
    const state = G.newGame(D);
    state.minutes = 610;
    expect(presentIn(state, D, D.scenes.market).sort()).toEqual(['affiong', 'ekaette', 'nkoyo']);
    state.minutes = 840;
    expect(presentIn(state, D, D.scenes.hair).sort()).toEqual(['ekaette', 'nkoyo']);
    state.minutes = 1200;
    expect(presentIn(state, D, D.scenes.square)).not.toContain('affiong'); // she has gone home
    expect(presentIn(state, D, D.scenes.square, { nkoyo: null })).not.toContain('nkoyo');
  });

  it('every demo line follows the Efik rule', () => {
    for (const [id, l] of Object.entries(D.dialogue.lines)) {
      if (!id.startsWith('demo.') || l.narration) continue;
      expect(l.efik, id).toBeNull();
      expect(l.status, id).toBe('needs-verification');
    }
  });
});
