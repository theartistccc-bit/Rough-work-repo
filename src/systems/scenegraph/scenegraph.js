// The video scene graph: which clip plays, what comes next, and what to preload.
// Pure functions over data/scenes.json and public/utin_video/clips.json (no DOM), so it is tested in Vitest.

/** Every way out of a node, most likely first. */
export function exits(node) {
  if (!node) return [];
  const out = [];
  const push = (id) => { if (id && !out.includes(id)) out.push(id); };
  push(node.next);
  push(node.success);
  for (const c of node.choices ?? []) { push(c.next); push(c.refused); }
  push(node.fail);
  push(node.refused);
  return out;
}

/** Split a clip id into words: "wrestle_grapple_loop" -> ["wrestle", "grapple", "loop"]. */
const words = (id) => id.split('_');

function sharedPrefix(a, b) {
  const x = words(a), y = words(b);
  let n = 0;
  while (n < x.length && n < y.length && x[n] === y[n]) n++;
  return n;
}

/** The real clip whose id shares the longest word prefix with `id` (null if none share any). */
export function nearestRealClip(id, clips) {
  let best = null, bestN = 0;
  for (const [cid, c] of Object.entries(clips)) {
    if (!c.file || cid === id) continue;
    const n = sharedPrefix(id, cid);
    if (n > bestN) { best = cid; bestN = n; }
  }
  return best;
}

/**
 * What to actually play for a clip id.
 * Returns { id, src, poster, loop, dur, from, to, card, placeholder, base }.
 * A placeholder (file: null) plays its fallback clip (explicit in data, else the nearest real one)
 * between from and to, then shows a text card.
 */
export function resolveClip(id, clips, fallbacks = {}) {
  const c = clips[id];
  if (!c) throw new Error(`unknown clip ${id}`);
  if (c.file) {
    return { id, base: id, src: c.file, poster: `posters/${id}.jpg`, loop: !!c.loop, dur: c.dur ?? null, from: 0, to: null, card: null, placeholder: false };
  }
  const fb = fallbacks[id] ?? {};
  const base = fb.clip ?? nearestRealClip(id, clips);
  if (!base || !clips[base]?.file) throw new Error(`placeholder ${id} has no real clip to fall back to`);
  const real = clips[base];
  // a looping clip used as a stand-in plays once through, then the card says what is missing
  const to = fb.to ?? (real.loop ? real.dur : null);
  return {
    id, base, src: real.file, poster: `posters/${base}.jpg`, loop: false, dur: real.dur ?? null,
    from: fb.from ?? 0, to, card: fb.card ?? c.role ?? id, placeholder: true,
  };
}

/** Clip ids a node shows, in the order it shows them. */
export function clipsOf(node) {
  if (!node) return [];
  return [node.clip, node.loop, node.still].filter(Boolean);
}

/**
 * Clips worth preloading from a node: breadth-first over exits, most likely branch first,
 * up to `depth` steps ahead. Returns resolved real files (no duplicates, placeholders mapped).
 */
export function likelyClips(graph, clips, fromId, { depth = 2, max = 3, fallbacks = graph.fallbacks } = {}) {
  const files = [];
  const seen = new Set([fromId]);
  let frontier = [fromId];
  for (let d = 0; d < depth && files.length < max; d++) {
    const nextFrontier = [];
    for (const id of frontier) {
      for (const nx of exits(graph.nodes[id])) {
        if (seen.has(nx)) continue;
        seen.add(nx);
        nextFrontier.push(nx);
        for (const cid of clipsOf(graph.nodes[nx])) {
          const r = resolveClip(cid, clips, fallbacks);
          if (!files.includes(r.src) && files.length < max) files.push(r.src);
        }
      }
    }
    frontier = nextFrontier;
  }
  return files;
}

/** Problems with a graph: missing nodes or clips, unreachable nodes, dead ends. [] when sound. */
export function validateGraph(graph, clips) {
  const errs = [];
  const nodes = graph.nodes ?? {};
  if (!nodes[graph.start]) errs.push(`start node ${graph.start} missing`);
  for (const [id, n] of Object.entries(nodes)) {
    for (const nx of exits(n)) if (!nodes[nx]) errs.push(`${id} -> ${nx}: no such node`);
    for (const cid of clipsOf(n)) {
      if (!clips[cid]) errs.push(`${id}: clip ${cid} not in clips.json`);
      else {
        try { resolveClip(cid, clips, graph.fallbacks); } catch (e) { errs.push(`${id}: ${e.message}`); }
      }
    }
    if (n.type !== 'end' && exits(n).length === 0) errs.push(`${id}: dead end (no exits)`);
  }
  // reachable from start
  const reach = new Set();
  const stack = [graph.start];
  while (stack.length) {
    const id = stack.pop();
    if (reach.has(id) || !nodes[id]) continue;
    reach.add(id);
    stack.push(...exits(nodes[id]));
  }
  for (const id of Object.keys(nodes)) if (!reach.has(id)) errs.push(`${id}: unreachable from ${graph.start}`);
  // every node can still reach an end
  const ends = new Set(Object.keys(nodes).filter((id) => nodes[id].type === 'end'));
  let grew = true;
  while (grew) {
    grew = false;
    for (const [id, n] of Object.entries(nodes)) {
      if (!ends.has(id) && exits(n).some((x) => ends.has(x))) { ends.add(id); grew = true; }
    }
  }
  for (const id of Object.keys(nodes)) if (!ends.has(id)) errs.push(`${id}: can never reach an end`);
  return errs;
}

/** All real clip files the graph can play (for size budgets and asset checks). */
export function allFiles(graph, clips) {
  const out = new Set();
  for (const n of Object.values(graph.nodes)) for (const cid of clipsOf(n)) out.add(resolveClip(cid, clips, graph.fallbacks).src);
  return [...out];
}
