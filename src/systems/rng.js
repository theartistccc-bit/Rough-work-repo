// Small seeded random generator so village events are repeatable in tests.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function weightedPick(list, rng, weightKey = 'weight') {
  const total = list.reduce((s, x) => s + (x[weightKey] ?? 1), 0);
  let r = rng() * total;
  for (const x of list) {
    r -= x[weightKey] ?? 1;
    if (r < 0) return x;
  }
  return list[list.length - 1];
}
