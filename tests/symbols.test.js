// Nsibidi in the video slice: only verified, non-restricted signs from symbols.json, each with a named source.
import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { DATA as D } from '../src/data/index.js';
import { usableSymbols, symbolById, signsOf, discoverSigns } from '../src/systems/symbols/symbols.js';

describe('Nsibidi signs', () => {
  it('every sign has a name, a meaning, a named source and its image', () => {
    for (const s of D.symbols.symbols) {
      expect(s.name, s.id).toBeTruthy();
      expect(s.meaning, s.id).toBeTruthy();
      expect(s.source, s.id).toMatch(/(Macgregor|Dayrell) 19(09|10|11)/);
      expect(existsSync(`public/utin_video/${D.symbols.image_root}${s.image}`), s.id).toBe(true);
    }
  });

  it('signsOf still reads node.sign', () => {
    for (const [id, node] of Object.entries(D.video.nodes)) {
      for (const sid of signsOf(node)) expect(symbolById(D.symbols, sid), `${id} → ${sid}`).not.toBeNull();
    }
  });

  it('unverified or restricted signs never show', () => {
    const data = { symbols: [
      { id: 'a', verified: true }, { id: 'b', verified: false }, { id: 'c', verified: true, restricted: true },
    ] };
    expect(usableSymbols(data).map((s) => s.id)).toEqual(['a']);
    expect(discoverSigns([], ['a', 'b', 'c', 'x'], data).newly).toEqual(['a']);
  });

  it('a sign is found once, in the order met', () => {
    let r = discoverSigns([], ['canoe'], D.symbols);
    expect(r.newly).toEqual(['canoe']);
    r = discoverSigns(r.found, ['canoe', 'fire', 'stars_night'], D.symbols);
    expect(r.newly).toEqual(['fire', 'stars_night']);
    expect(r.found).toEqual(['canoe', 'fire', 'stars_night']);
  });

  it('signsOf takes one id or a list', () => {
    expect(signsOf({ sign: 'fire' })).toEqual(['fire']);
    expect(signsOf({ sign: ['a', 'b'] })).toEqual(['a', 'b']);
    expect(signsOf({})).toEqual([]);
  });
});

describe('reading Nsibidi', () => {
  it('offers the true meaning and two other recorded meanings', async () => {
    const { readOptions } = await import('../src/systems/symbols/symbols.js');
    const { makeRng } = await import('../src/systems/rng.js');
    const o = readOptions(D.symbols, 'wrestler', makeRng(3));
    expect(o).toHaveLength(3);
    expect(o.filter((x) => x.correct)).toEqual([{ id: 'wrestler', meaning: 'A man dressed ready for a wrestling bout', correct: true }]);
    const recorded = new Set(D.symbols.symbols.map((s) => s.meaning));
    for (const x of o) expect(recorded.has(x.meaning)).toBe(true);
  });

  it('a sign read right stays read', async () => {
    const { recordRead } = await import('../src/systems/symbols/symbols.js');
    let r = recordRead({}, 'fire', false);
    expect(r.fire).toBe(false);
    r = recordRead(r, 'fire', true);
    r = recordRead(r, 'fire', false);
    expect(r.fire).toBe(true);
  });

  it('every read node, quest sign, tag and mark uses a usable sign; read nodes say where the sign is', () => {
    for (const [id, n] of Object.entries(D.video.nodes)) {
      const ids = [n.type === 'read' ? n.sign : null, n.quest?.sign, ...Object.values(n.tags ?? {}), ...(n.marks ?? []).map((m) => m.sign),
        ...(n.tasks ?? []).map((t) => t.quest?.sign)].filter(Boolean);
      for (const s of ids) expect(symbolById(D.symbols, s), `${id}: ${s}`).not.toBeNull();
      if (n.type === 'read') { expect(n.context, id).toBeTruthy(); expect(n.next, id).toBeTruthy(); }
      for (const m of n.marks ?? []) for (const k of ['x', 'y', 'h']) expect(m[k]).toBeGreaterThan(0);
    }
  });

  it('Nsibidi carries the slice: at least four signs must be read and the wrestling starts with a challenge sign', () => {
    const reads = Object.entries(D.video.nodes).filter(([, n]) => n.type === 'read');
    expect(reads.length).toBeGreaterThanOrEqual(4);
    expect(D.video.nodes.read_challenge.next).toBe('wrestle_1');
    expect(D.video.nodes.read_challenge.sign).toBe('wrestler');
  });
});
