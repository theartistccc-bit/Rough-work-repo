// Walkable areas painted over a scene: outer polygons (union) minus holes.
// Points are [x, y] in painting pixels. No Phaser here, so it is tested in Vitest.

export function pointInPoly([x, y], poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** area: { polys: [[[x,y]...]...], holes: [[[x,y]...]...] } */
export function inside(area, p) {
  return area.polys.some((poly) => pointInPoly(p, poly)) && !(area.holes ?? []).some((h) => pointInPoly(p, h));
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Every few pixels along a->b must be walkable. */
export function segmentClear(area, a, b, step = 5) {
  const n = Math.max(1, Math.ceil(dist(a, b) / step));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    if (!inside(area, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])) return false;
  }
  return true;
}

function closestOnSegment(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return [a[0] + dx * t, a[1] + dy * t];
}

/** The walkable point closest to p (p itself if it is walkable). */
export function nearestInside(area, p) {
  if (inside(area, p)) return [p[0], p[1]];
  let best = null, bestD = Infinity;
  for (const poly of [...area.polys, ...(area.holes ?? [])]) {
    for (let i = 0; i < poly.length; i++) {
      const q = closestOnSegment(p, poly[i], poly[(i + 1) % poly.length]);
      // the edge itself is ambiguous: look in a small ring around it for a walkable spot
      for (const r of [2, 4, 8, 14]) {
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2;
          const c = [q[0] + Math.cos(a) * r, q[1] + Math.sin(a) * r];
          const d = dist(p, c);
          if (d < bestD && inside(area, c)) { best = c; bestD = d; }
        }
        if (best && bestD < dist(p, q) + r + 1) break;
      }
    }
  }
  return best ?? [p[0], p[1]];
}

/** Corners to route around: polygon vertices pushed a few pixels into walkable ground. */
export function waypoints(area, push = 6) {
  const out = [];
  for (const poly of [...area.polys, ...(area.holes ?? [])]) {
    for (let i = 0; i < poly.length; i++) {
      const v = poly[i];
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const c = [v[0] + Math.cos(a) * push, v[1] + Math.sin(a) * push];
        if (inside(area, c)) { out.push(c); break; }
      }
    }
  }
  return out;
}

/** Build once per scene: waypoints and which pairs can see each other. */
export function buildNav(area) {
  const pts = waypoints(area);
  const edges = pts.map(() => []);
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      if (segmentClear(area, pts[i], pts[j])) {
        const d = dist(pts[i], pts[j]);
        edges[i].push([j, d]);
        edges[j].push([i, d]);
      }
    }
  }
  return { area, pts, edges };
}

/** Shortest walkable route from -> to (to is pulled onto walkable ground). Returns [[x,y]...] excluding `from`. */
export function findPath(nav, from, to) {
  const { area, pts, edges } = nav;
  const start = inside(area, from) ? from : nearestInside(area, from);
  const goal = nearestInside(area, to);
  if (segmentClear(area, start, goal)) return [goal];
  const n = pts.length;
  const S = n, T = n + 1;
  const all = [...pts, start, goal];
  const adj = (i) => {
    if (i === S) return pts.map((p, j) => [j, segmentClear(area, start, p) ? dist(start, p) : -1]).filter((e) => e[1] >= 0);
    const base = edges[i] ?? [];
    return segmentClear(area, all[i], goal) ? [...base, [T, dist(all[i], goal)]] : base;
  };
  // Dijkstra; graphs here are a few dozen points
  const d = new Array(n + 2).fill(Infinity), prev = new Array(n + 2).fill(-1), done = new Array(n + 2).fill(false);
  d[S] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < n + 2; i++) if (!done[i] && d[i] < Infinity && (u < 0 || d[i] < d[u])) u = i;
    if (u < 0 || u === T) break;
    done[u] = true;
    for (const [v, w] of adj(u)) if (d[u] + w < d[v]) { d[v] = d[u] + w; prev[v] = u; }
  }
  if (d[T] === Infinity) return [goal]; // unreachable: walk straight and let the mover slide
  const path = [];
  for (let u = T; u !== S; u = prev[u]) path.unshift(all[u]);
  return path;
}

/** How big a person is at painting y: linear between two calibration rows, clamped. */
export function depthScale(depth, y) {
  const t = Math.max(0, Math.min(1, (y - depth.y0) / (depth.y1 - depth.y0)));
  return depth.s0 + (depth.s1 - depth.s0) * t;
}

/** Turn data polygons ({ polys, holes } of flat [x,y,x,y...] or [[x,y]...]) into point arrays. */
export function areaFrom(def) {
  const pts = (p) => (typeof p[0] === 'number' ? p.reduce((a, v, i) => (i % 2 ? a : [...a, [v, p[i + 1]]]), []) : p);
  return { polys: (def.polys ?? []).map(pts), holes: (def.holes ?? []).map(pts) };
}
