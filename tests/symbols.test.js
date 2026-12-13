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

  it('every sign a scene uses exists and is usable', () => {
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
