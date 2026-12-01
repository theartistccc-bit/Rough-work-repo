// Inventory is a plain { itemId: count } object. Functions return new objects; zero counts are removed.

export function count(inv, id) {
  return inv?.[id] ?? 0;
}

export function has(inv, needs) {
  return Object.entries(needs).every(([id, n]) => count(inv, id) >= n);
}

export function add(inv, gains) {
  const out = { ...inv };
  for (const [id, n] of Object.entries(gains)) {
    out[id] = (out[id] ?? 0) + n;
    if (out[id] <= 0) delete out[id];
  }
  return out;
}

export function remove(inv, costs) {
  const neg = {};
  for (const [id, n] of Object.entries(costs)) neg[id] = -n;
  return add(inv, neg);
}

/** Ids of items in the inventory that belong to a category, e.g. 'fish'. */
export function idsInCategory(inv, items, category) {
  return Object.keys(inv).filter((id) => items[id]?.category === category && inv[id] > 0);
}

export function countCategory(inv, items, category) {
  return idsInCategory(inv, items, category).reduce((s, id) => s + inv[id], 0);
}
