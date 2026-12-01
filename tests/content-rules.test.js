// Guards for the project's hard rules, checked against the data files themselves.
import { describe, it, expect } from 'vitest';
import { DATA as D } from '../src/data/index.js';
import manifest from '../assets/manifest.json';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const allJson = () => readdirSync('data').filter((f) => f.endsWith('.json')).map((f) => [f, readFileSync(join('data', f), 'utf8')]);
const walk = (dir) => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });

describe('hard rules', () => {
  it('rule 1: no money words anywhere in content', () => {
    const banned = /\b(coins?|cash|money|currency|prices?|cowries? as money|shillings?|pounds sterling)\b/i;
    for (const [f, txt] of allJson()) {
      const stripped = txt.replace(/"_note"[^\n]*|"_why"[^\n]*|"todo"[^\n]*/g, '');
      expect(banned.test(stripped), f).toBe(false);
    }
  });

  it('rule 2: no NPC line has Efik unless verified; every NPC line carries the pending structure', () => {
    for (const [id, l] of Object.entries(D.dialogue.lines)) {
      if (l.narration) continue;
      expect(l, id).toHaveProperty('efik');
      expect(typeof l.en, id).toBe('string');
      if (l.efik !== null) expect(l.status, id).toBe('verified');
      else expect(l.status, id).toBe('needs-verification');
    }
    for (const t of D.festivals.moonlight.tales) if (t.efik !== null) expect(t.status).toBe('verified');
  });

  it('rule 3: only verified symbols, none restricted', () => {
    for (const s of D.symbols.symbols) {
      expect(s.verified).toBe(true);
      expect(s.restricted).not.toBe(true);
    }
  });

  it('rule 4: no modern or colonial items', () => {
    const banned = /\b(gun|rifle|musket|bottle|zinc|metal roof|iron sheet|plastic|tin can|matches|kerosene|lantern|clock|watch|printed cloth|ankara|bicycle|cement)\b/i;
    for (const [id, it] of Object.entries(D.items)) expect(banned.test(`${id} ${it.name}`), id).toBe(false);
    const bannedText = /\b(guns?|rifles?|muskets?|bottles?|zinc|metal roof|iron sheets?|plastic|kerosene|lanterns?|wristwatch|ankara|bicycles?|cement)\b/i;
    for (const [f, txt] of allJson()) {
      const stripped = txt.replace(/"_note"[^\n]*|"todo"[^\n]*/g, '');
      expect(bannedText.test(stripped), f).toBe(false);
    }
  });

  it('code never hard-codes NPC names', () => {
    const names = Object.values(D.npcs).map((n) => n.name.replace(/^(Uncle|Elder) /, ''));
    for (const file of walk('src').filter((p) => p.endsWith('.js'))) {
      const src = readFileSync(file, 'utf8');
      for (const n of names) expect(src.includes(n), `${file} mentions ${n}`).toBe(false);
    }
  });
});

describe('data integrity', () => {
  it('every item referenced in barter, recipes, repairs, gathering and fishing exists', () => {
    const ids = new Set(Object.keys(D.items));
    for (const t of Object.values(D.barter.traders)) {
      for (const k of [...Object.keys(t.stock), ...Object.keys(t.typical), ...Object.keys(t.wants), ...t.refuses]) expect(ids.has(k), k).toBe(true);
    }
    for (const r of Object.values(D.recipes.recipes)) {
      expect(ids.has(r.makes)).toBe(true);
      for (const i of r.ingredients) if (i.item) expect(ids.has(i.item), i.item).toBe(true);
    }
    for (const p of Object.values(D.repairs.hut.parts)) for (const k of Object.keys(p.needs)) expect(ids.has(k)).toBe(true);
    for (const g of Object.values(D.rules.gather)) expect(ids.has(g.item)).toBe(true);
    for (const f of D.fishing.fish) expect(ids.has(f.item)).toBe(true);
  });

  it('every conversation and talk line points to a real line', () => {
    const lines = D.dialogue.lines;
    for (const c of Object.values(D.dialogue.conversations)) for (const l of c.lines) expect(lines[l], l).toBeDefined();
    for (const t of Object.values(D.dialogue.talk)) {
      for (const l of [...(t.idle ?? []), ...Object.values(t.byActivity ?? {})]) expect(lines[l], l).toBeDefined();
      for (const c of [t.first, t.feed].filter(Boolean)) expect(D.dialogue.conversations[c], c).toBeDefined();
    }
  });

  it('every trader has refusal and acceptance lines', () => {
    for (const id of Object.keys(D.barter.traders)) {
      for (const k of ['accept', 'generous', 'short', 'refuse.item', 'refuse.stock', 'refuse.closed', 'refuse.tired']) {
        expect(D.dialogue.lines[`${id}.${k}`], `${id}.${k}`).toBeDefined();
      }
    }
  });

  it('every sprite used by NPCs and props is in the asset manifest', () => {
    const keys = new Set(Object.keys(manifest.sprites));
    for (const n of Object.values(D.npcs)) expect(keys.has(n.sprite), n.sprite).toBe(true);
    for (const p of D.world.props) expect(keys.has(p.sprite), p.sprite).toBe(true);
    for (const b of D.world.buildings) if (b.kind !== 'player_hut') expect(keys.has(b.kind), b.kind).toBe(true);
  });

  it('quest targets are real places', () => {
    for (const q of Object.values(D.quests.quests)) if (q.target) expect(D.world.places[q.target], q.target).toBeDefined();
  });
});
