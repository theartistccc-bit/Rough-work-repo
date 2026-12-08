// Cut a still picture of a person into the pieces the walk moves: torso, the two halves of the
// wrapper below the hips, each shin and foot, each upper arm and forearm. Where a hand covered the
// wrapper, the cloth is filled in from beside it, so nothing shows a hole when the arm swings away.
// Pure (works on an RGBA array), run once per picture at load. Joint positions come from data
// (paintings.json "rigs"), the cut lines from the picture itself.

const lerpEdge = (edge, y) => {
  if (y <= edge[0][0]) return edge[0][1];
  for (let i = 1; i < edge.length; i++) {
    const [y1, x1] = edge[i];
    const [y0, x0] = edge[i - 1];
    if (y <= y1) return y1 === y0 ? x1 : x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
  }
  return edge[edge.length - 1][1];
};

export const isSkin = (r, g, b) => r > g && r >= b; // brown skin: red over green over blue; the cloth is blue
export const isCloth = (r, g, b) => b > r + 6;

/**
 * @param {Uint8ClampedArray} px  RGBA, w x h
 * @returns {{ parts: Record<string, Uint8ClampedArray>, owner: Int8Array }}
 *   parts: one RGBA image per piece (same size as the picture; pieces overlap a little at joints)
 *   owner: for tests: which piece each pixel went to (-1 none, else index into PART_NAMES)
 */
export const PART_NAMES = ['torso', 'wrap0', 'wrap1', 'shin0', 'foot0', 'shin1', 'foot1', 'upper0', 'fore0', 'upper1', 'fore1'];

export function segment(px, w, h, rig) {
  const ov = Math.max(2, Math.round(h * (rig.overlap ?? 0.008)));
  const owner = new Int8Array(w * h).fill(-1);
  const idx = Object.fromEntries(PART_NAMES.map((n, i) => [n, i]));
  const arms = rig.arms ?? [];
  const at = (x, y) => (y * w + x) * 4;
  // quick lookups: what kind of piece each id is, and each arm's cut lines row by row
  const KIND = PART_NAMES.map((n) => n.replace(/\d$/, ''));
  const isArmId = KIND.map((k) => k === 'upper' || k === 'fore');
  const isBodyId = KIND.map((k) => k === 'torso' || k === 'wrap');
  const isArm = (k) => owner[k] >= 0 && isArmId[owner[k]];
  const isWrap = (k) => owner[k] >= 0 && KIND[owner[k]] === 'wrap';
  const isBody = (k) => owner[k] >= 0 && isBodyId[owner[k]];
  const rows = (edge) => Float64Array.from({ length: h }, (_, y) => lerpEdge(edge, y));
  const cut = arms.map((A) => rows(A.edge));
  const cloth = arms.map((A) => (A.fill ? rows(A.fill.edge) : null));

  // which arm (if any) a pixel belongs to
  const armOf = (x, y, o) => {
    for (let i = 0; i < arms.length; i++) {
      const A = arms[i];
      if (y < A.top || y > A.bottom) continue;
      const e = cut[i][y];
      if (A.side === 'left' ? x > e : x < e) continue;
      // a faint dark fringe along the cut belongs to nobody (it would show as a dark tab)
      if (px[o + 3] < 110 && Math.abs(x - e) < 9) return -2;
      // beside the cloth (outside its outline) everything in the hand's reach is hand, shadows too
      const outside = A.fill && y >= A.fill.from && y <= A.fill.to && (A.side === 'left' ? x < cloth[i][y] : x > cloth[i][y]);
      if (y >= A.skinBelow && !outside && !isSkin(px[o], px[o + 1], px[o + 2])) continue;
      return i;
    }
    return -1;
  };

  const UPPER = [idx.upper0, idx.upper1], FORE = [idx.fore0, idx.fore1];
  const SHIN = [idx.shin0, idx.shin1], FOOT = [idx.foot0, idx.foot1], WRAP = [idx.wrap0, idx.wrap1];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = at(x, y);
      if (px[o + 3] === 0) continue;
      const a = armOf(x, y, o);
      if (a === -2) continue;
      if (a >= 0) { owner[y * w + x] = y < arms[a].elbow[1] ? UPPER[a] : FORE[a]; continue; }
      const half = x < rig.split ? 0 : 1;
      // below the hem line only skin is leg (the hem's pale stitching stays with the cloth)
      if (y >= rig.legTop && !(y < rig.hemBottom && !isSkin(px[o], px[o + 1], px[o + 2]))) {
        owner[y * w + x] = y < rig.legs[half].ankle[1] ? SHIN[half] : FOOT[half];
        continue;
      }
      owner[y * w + x] = y < rig.hipY ? idx.torso : WRAP[half];
    }
  }

  // a limb is one piece: specks cut off from it (a fold's shadow, a stray edge) would float alongside.
  // One pass: flood each limb's connected patches, then drop patches much smaller than its biggest.
  const comp = new Int32Array(w * h).fill(-1);
  const sizes = [], ids = [];
  const queue = new Int32Array(w * h);
  for (let k0 = 0; k0 < w * h; k0++) {
    const lab = owner[k0];
    if (lab < 0 || isBodyId[lab] || comp[k0] >= 0) continue;
    const c = sizes.length;
    let qh = 0, qt = 0;
    queue[qt++] = k0; comp[k0] = c;
    while (qh < qt) {
      const k = queue[qh++], x = k % w, y = (k - x) / w;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          const n = ny * w + nx;
          if (comp[n] < 0 && owner[n] === lab) { comp[n] = c; queue[qt++] = n; }
        }
      }
    }
    sizes.push(qt); ids.push(lab);
  }
  const biggest = {};
  sizes.forEach((n, c) => { biggest[ids[c]] = Math.max(biggest[ids[c]] ?? 0, n); });
  for (let k = 0; k < w * h; k++) {
    const c = comp[k];
    if (c >= 0 && sizes[c] < biggest[ids[c]] * 0.2) owner[k] = -1;
  }

  // fill the cloth hidden behind each hand, mirrored from the cloth beside it
  const fill = new Uint8ClampedArray(px);
  const filled = new Int8Array(w * h).fill(-1);
  for (const A of arms) {
    if (!A.fill) continue;
    const dir = A.side === 'left' ? 1 : -1; // cloth lies to the right of a left-side hand
    for (let y = A.fill.from; y <= A.fill.to; y++) {
      const e = Math.round(lerpEdge(A.fill.edge, y)); // the cloth's own outline behind the hand
      // each run of hand pixels inside the outline takes the cloth just past it, mirrored
      const stop = Math.round(lerpEdge(A.edge, y)) + dir * 2;
      let x = e;
      while (x >= 0 && x < w && (stop - x) * dir > 0) {
        if (!isArm(y * w + x)) { x += dir; continue; }
        let c = x;
        while (c >= 0 && c < w && !isWrap(y * w + c)) c += dir;
        if (c < 0 || c >= w) break;
        for (let xx = x; xx !== c; xx += dir) {
          const k = y * w + xx;
          if (!isArm(k) && owner[k] >= 0) continue;
          let sx = Math.max(0, Math.min(w - 1, c + (c - xx)));
          if (!isWrap(y * w + sx)) sx = c;
          const so = at(sx, y), o = at(xx, y);
          fill[o] = px[so]; fill[o + 1] = px[so + 1]; fill[o + 2] = px[so + 2]; fill[o + 3] = 255;
          filled[k] = xx < rig.split ? idx.wrap0 : idx.wrap1;
        }
        x = c;
      }
    }
  }

  // behind each arm, carry the body on a few pixels past the cut (mirrored from its own edge), so a
  // swinging arm uncovers chest or cloth, not a gap
  for (const A of arms) {
    const dir = A.side === 'left' ? -1 : 1; // the arm lies this way from the edge
    const reach = Math.round(h * (rig.backfill ?? 0.012));
    for (let y = A.top; y <= A.bottom; y++) {
      const e = Math.round(lerpEdge(A.edge, y));
      const inner = e - dir; // first body pixel next to the cut
      if (inner < 0 || inner >= w) continue;
      const own = owner[y * w + inner];
      if (!isBody(y * w + inner)) continue;
      for (let d = 0; d < reach; d++) {
        const x = e + dir * d;
        if (x < 0 || x >= w) break;
        const k = y * w + x;
        if (filled[k] >= 0 || !isArm(k)) continue;
        const sx = Math.max(0, Math.min(w - 1, inner - dir * (d + reach))); // from a little inside, past the shadowed crease
        const so = at(isBody(y * w + sx) ? sx : inner, y);
        const o = at(x, y);
        fill[o] = px[so]; fill[o + 1] = px[so + 1]; fill[o + 2] = px[so + 2]; fill[o + 3] = 255;
        filled[k] = own;
      }
    }
  }

  // write each piece; neighbours share a few rows so joints don't open when they bend
  const parts = PART_NAMES.map(() => new Uint8ClampedArray(w * h * 4));
  const put = (id, o, src) => {
    const d = parts[id];
    d[o] = src[o]; d[o + 1] = src[o + 1]; d[o + 2] = src[o + 2]; d[o + 3] = src[o + 3];
  };
  const id = Object.fromEntries(PART_NAMES.map((n, i) => [n, i]));
  const top = arms.map((A, j) => cut[j][A.top]);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const k = y * w + x, o = k * 4;
      const own = owner[k];
      if (filled[k] >= 0) put(filled[k], o, fill);
      if (own < 0) continue;
      put(own, o, px);
      const half = x < rig.split ? 0 : 1;
      const kind = KIND[own];
      // overlaps: torso a little into the wrapper, shin a little over the foot, upper arm over the elbow
      if (kind === 'wrap' && y < rig.hipY + ov) put(id.torso, o, px);
      else if (kind === 'foot' && y < rig.legs[half].ankle[1] + ov) put(id['shin' + half], o, px);
      else if (kind === 'fore') { const j = own === id.fore0 ? 0 : 1; if (y < arms[j].elbow[1] + ov) put(id['upper' + j], o, px); }
      // the upper arm reaches up under the shoulder, so swinging never opens a step there
      for (let j = 0; j < arms.length; j++) {
        const A = arms[j];
        if (y >= A.shoulder[1] && y < A.top && (A.side === 'left' ? x <= top[j] : x >= top[j])) put(id['upper' + j], o, px);
      }
    }
  }
  return { parts: Object.fromEntries(PART_NAMES.map((n, i) => [n, parts[i]])), owner, filled };

}
