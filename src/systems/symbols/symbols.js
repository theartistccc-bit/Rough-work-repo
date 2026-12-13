// Nsibidi: only verified, non-restricted symbols may ever be shown. "Unexplained" is allowed.
export function usableSymbols(data) {
  return (data.symbols ?? []).filter((s) => s.verified === true && !s.restricted);
}

export function symbolMeaning(symbol) {
  return symbol.meaning && symbol.verified ? symbol.meaning : 'Unexplained';
}

/** The usable symbol with this id, or null (unknown, unverified or restricted ids never show). */
export function symbolById(data, id) {
  return usableSymbols(data).find((s) => s.id === id) ?? null;
}

/** A node's signs as a list: "sign" may be one id or a list of ids. */
export function signsOf(node) {
  const s = node?.sign;
  return s == null ? [] : Array.isArray(s) ? s : [s];
}

/** Add the node's signs to what the player has found. Returns the new list and the ones found just now. */
export function discoverSigns(found, ids, data) {
  const have = new Set(found);
  const newly = [];
  for (const id of ids) {
    if (have.has(id) || !symbolById(data, id)) continue;
    have.add(id);
    newly.push(id);
  }
  return { found: [...found, ...newly], newly };
}

/** Three meanings to choose from when reading a sign: the true one and two other recorded meanings. */
export function readOptions(data, id, rng = Math.random) {
  const all = usableSymbols(data);
  const truth = all.find((s) => s.id === id);
  if (!truth) return [];
  const others = all.filter((s) => s.id !== id && s.meaning !== truth.meaning);
  const picks = [];
  while (picks.length < 2 && others.length) picks.push(others.splice(Math.floor(rng() * others.length), 1)[0]);
  const opts = [truth, ...picks].map((s) => ({ id: s.id, meaning: s.meaning, correct: s.id === id }));
  for (let i = opts.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [opts[i], opts[j]] = [opts[j], opts[i]]; }
  return opts;
}

/** Record a reading. A sign read right once stays read. */
export function recordRead(read, id, correct) {
  return { ...read, [id]: read[id] === true ? true : !!correct };
}
