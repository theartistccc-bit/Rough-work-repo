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
