// Placeholder art, drawn with simple shapes until real art exists. Each function draws one sprite
// key. If assets/manifest.json maps the key to a file, that file is used instead.

const SKIN = 0x6b3f26;
const SKIN_DARK = 0x4a2c1a;
const HAIR = 0x1a1009;
const hex = (s) => (typeof s === 'string' ? parseInt(s.replace('#', ''), 16) : s);
const shade = (c, f) => {
  const r = Math.min(255, ((c >> 16) & 255) * f), g = Math.min(255, ((c >> 8) & 255) * f), b = Math.min(255, (c & 255) * f);
  return (r << 16) | (g << 8) | b;
};

export const PERSON_W = 44;
export const PERSON_H = 84;

export function drawPerson(g, look) {
  const wrap = hex(look.wrapper);
  const top = look.top ? hex(look.top) : null;
  const cx = PERSON_W / 2;
  g.fillStyle(0x000000, 0.25).fillEllipse(cx, PERSON_H - 5, 30, 9);
  g.fillStyle(SKIN_DARK).fillRect(cx - 7, 58, 5, 21).fillRect(cx + 2, 58, 5, 21);
  // wrapper (tied at the waist)
  g.fillStyle(wrap).fillPoints([{ x: cx - 11, y: 38 }, { x: cx + 11, y: 38 }, { x: cx + 13, y: 64 }, { x: cx - 13, y: 64 }], true);
  g.fillStyle(shade(wrap, 1.35)).fillRect(cx - 11, 46, 22, 3);
  g.fillStyle(shade(wrap, 0.7)).fillRect(cx - 11, 38, 22, 3);
  // torso and arms
  g.fillStyle(top ?? SKIN).fillRect(cx - 9, 22, 18, 18);
  g.fillStyle(SKIN).fillRect(cx - 13, 24, 4, 17).fillRect(cx + 9, 24, 4, 17);
  // head
  g.fillStyle(SKIN).fillRect(cx - 3, 17, 6, 6).fillCircle(cx, 12, 8);
  switch (look.hair) {
    case 'wrap':
      g.fillStyle(shade(wrap, 1.25)).fillEllipse(cx, 6, 20, 12).fillTriangle(cx + 6, 3, cx + 14, -0, cx + 9, 8);
      break;
    case 'grey':
      g.fillStyle(0xcfc6b4).fillEllipse(cx, 6, 17, 9);
      break;
    case 'bun':
      g.fillStyle(HAIR).fillEllipse(cx, 6, 17, 9).fillCircle(cx, 0, 5);
      break;
    case 'threaded':
      g.fillStyle(HAIR).fillEllipse(cx, 6, 17, 9);
      for (let i = -2; i <= 2; i++) g.fillTriangle(cx + i * 3.4 - 2, 5, cx + i * 3.4, -7 + Math.abs(i) * 2, cx + i * 3.4 + 2, 5);
      g.fillStyle(0xe8d9b0).fillRect(cx - 7, 2, 14, 2);
      break;
    default:
      g.fillStyle(HAIR).fillEllipse(cx, 6, 17, 8);
  }
  if (look.staff) g.lineStyle(3, 0x5c3c22).lineBetween(cx + 15, 10, cx + 15, PERSON_H - 4);
}

function thatch(g, x0, x1, yBase, apex, color, gaps = false) {
  g.fillStyle(color).fillTriangle(x0, yBase, x1, yBase, (x0 + x1) / 2, apex);
  g.fillStyle(shade(color, 0.85)).fillRect(x0 + 4, yBase - 6, x1 - x0 - 8, 8);
  g.lineStyle(2, shade(color, 0.72), 0.9);
  for (let i = -5; i <= 5; i++) g.lineBetween((x0 + x1) / 2, apex + 2, (x0 + x1) / 2 + i * ((x1 - x0) / 11), yBase - 2);
  if (gaps) {
    g.fillStyle(0x2a1a0d, 0.9);
    g.fillTriangle(x0 + 40, yBase - 10, x0 + 70, yBase - 10, x0 + 60, yBase - 40);
    g.fillEllipse(x1 - 50, yBase - 30, 26, 14).fillEllipse((x0 + x1) / 2, apex + 30, 14, 10);
    g.lineStyle(3, 0x4a3018).lineBetween(x0 + 46, yBase - 10, x0 + 60, yBase - 44).lineBetween(x1 - 60, yBase - 8, x1 - 44, yBase - 40);
  }
}

function walls(g, broken) {
  const c = broken ? 0x8e5a3a : 0xa85a32;
  g.fillStyle(0x000000, 0.22).fillEllipse(90, 146, 160, 18);
  g.fillStyle(c).fillRect(28, 80, 124, 64);
  g.fillStyle(shade(c, 0.82)).fillRect(112, 80, 40, 64);
  g.fillStyle(shade(c, 1.15)).fillRect(28, 128, 124, 6);
  if (broken) {
    g.fillStyle(0x2a1a0d).fillEllipse(54, 104, 18, 22).fillEllipse(134, 116, 16, 12);
    g.lineStyle(2, 0x4a2a16).lineBetween(40, 90, 52, 112).lineBetween(52, 112, 46, 130).lineBetween(124, 86, 132, 104);
    g.fillStyle(0x7a4c30).fillTriangle(140, 144, 160, 144, 150, 128);
  } else {
    g.fillStyle(0xe8d9b0, 0.5);
    for (let i = 0; i < 5; i++) g.fillRect(38 + i * 22, 118, 10, 3);
  }
}

function door(g, broken) {
  if (broken) {
    g.fillStyle(0x1a0f08).fillRect(78, 104, 26, 40);
    g.fillStyle(0x6a4220);
    g.fillPoints([{ x: 70, y: 144 }, { x: 76, y: 144 }, { x: 96, y: 104 }, { x: 90, y: 104 }], true);
  } else {
    g.fillStyle(0x1a0f08).fillRect(77, 102, 28, 42);
    g.fillStyle(0x8a5a2e).fillRect(79, 104, 24, 40);
    g.lineStyle(1, 0x5c3c22);
    for (let i = 0; i < 6; i++) g.lineBetween(79, 108 + i * 6, 103, 108 + i * 6);
    for (let i = 0; i < 4; i++) g.lineBetween(82 + i * 6, 104, 82 + i * 6, 144);
  }
}

export const SPRITES = {
  hut: { w: 180, h: 150, draw: (g) => { walls(g, false); door(g, false); thatch(g, 8, 172, 88, 10, 0xcaa04a); } },
  hut_large: {
    w: 230, h: 175,
    draw: (g) => {
      g.fillStyle(0x000000, 0.22).fillEllipse(115, 170, 210, 20);
      g.fillStyle(0xa05432).fillRect(30, 96, 170, 72);
      g.fillStyle(0x8a4628).fillRect(150, 96, 50, 72);
      g.fillStyle(0x3a2412);
      for (const x of [40, 80, 150, 190]) g.fillRect(x - 4, 96, 8, 72);
      g.fillStyle(0xe8d9b0, 0.6);
      for (const x of [40, 80, 150, 190]) for (let k = 0; k < 4; k++) g.fillRect(x - 3, 104 + k * 16, 6, 3);
      g.fillStyle(0x1a0f08).fillRect(102, 122, 30, 46);
      thatch(g, 6, 224, 104, 10, 0xc29640);
    },
  },
  player_hut_walls_broken: { w: 180, h: 150, draw: (g) => walls(g, true) },
  player_hut_walls: { w: 180, h: 150, draw: (g) => walls(g, false) },
  player_hut_door_broken: { w: 180, h: 150, draw: (g) => door(g, true) },
  player_hut_door: { w: 180, h: 150, draw: (g) => door(g, false) },
  player_hut_roof_broken: { w: 180, h: 150, draw: (g) => thatch(g, 8, 172, 94, 26, 0x8f7d58, true) },
  player_hut_roof: { w: 180, h: 150, draw: (g) => thatch(g, 8, 172, 88, 10, 0xd9ac4c) },
  stall: {
    w: 150, h: 120,
    draw: (g) => {
      g.fillStyle(0x000000, 0.22).fillEllipse(75, 114, 140, 14);
      g.fillStyle(0x5c3c22).fillRect(14, 30, 6, 84).fillRect(130, 30, 6, 84);
      g.fillStyle(0xb98a4a).fillRect(4, 20, 142, 16);
      g.lineStyle(2, 0x8a6430);
      for (let i = 0; i < 14; i++) g.lineBetween(8 + i * 10, 20, 8 + i * 10, 36);
      g.fillStyle(0x8a5a2e).fillRect(18, 82, 114, 12);
      g.fillStyle(0x9c6b35).fillEllipse(42, 80, 30, 12).fillEllipse(75, 80, 30, 12).fillEllipse(108, 80, 30, 12);
      g.fillStyle(0x7a4a28).fillCircle(36, 74, 6).fillCircle(46, 74, 6);
      g.fillStyle(0x4f9634).fillCircle(72, 73, 7).fillCircle(80, 75, 5);
      g.fillStyle(0xd9531e).fillCircle(108, 72, 7);
    },
  },
  palm: {
    w: 120, h: 190,
    draw: (g) => {
      g.fillStyle(0x000000, 0.2).fillEllipse(50, 184, 44, 10);
      g.lineStyle(9, 0x7a5230).beginPath().moveTo(48, 184);
      for (let t = 0; t <= 1; t += 0.1) g.lineTo(48 + Math.sin(t * 1.6) * 16, 184 - t * 140);
      g.strokePath();
      g.lineStyle(2, 0x5c3c22);
      for (let i = 1; i < 8; i++) { const y = 184 - i * 17, x = 48 + Math.sin(i / 10 * 1.6) * 16; g.lineBetween(x - 4, y, x + 5, y - 2); }
      const tx = 64, ty = 46;
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        g.lineStyle(6, i % 2 ? 0x3f7d2a : 0x4f9634).beginPath().moveTo(tx, ty);
        g.lineTo(tx + Math.cos(a) * 30, ty + Math.sin(a) * 14 - 10).lineTo(tx + Math.cos(a) * 52, ty + Math.sin(a) * 22 + 12).strokePath();
      }
      g.fillStyle(0xd9862b).fillCircle(60, 54, 4).fillCircle(66, 56, 4).fillCircle(63, 50, 4);
    },
  },
  tree: {
    w: 170, h: 190,
    draw: (g) => {
      g.fillStyle(0x000000, 0.22).fillEllipse(85, 182, 90, 14);
      g.fillStyle(0x4a3020).fillRect(76, 110, 18, 74);
      for (const [x, y, r, c] of [[50, 100, 44, 0x2f5a22], [118, 98, 46, 0x2f5a22], [85, 62, 54, 0x3a6b28], [60, 50, 34, 0x417a2c], [112, 52, 34, 0x356428]]) {
        g.fillStyle(c).fillCircle(x, y, r);
      }
    },
  },
  bush: { w: 70, h: 40, draw: (g) => { g.fillStyle(0x3a6b28).fillEllipse(24, 24, 40, 28).fillEllipse(46, 22, 40, 30); g.fillStyle(0x4f8a34).fillEllipse(36, 16, 30, 16); } },
  firepit: {
    w: 70, h: 36,
    draw: (g) => {
      g.fillStyle(0x3a2414).fillEllipse(35, 20, 44, 16);
      g.fillStyle(0x6b6358);
      for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; g.fillCircle(35 + Math.cos(a) * 26, 20 + Math.sin(a) * 10, 5); }
      g.fillStyle(0x2a160a).fillRect(22, 16, 26, 5);
    },
  },
  flame: {
    w: 34, h: 46,
    draw: (g) => {
      g.fillStyle(0xd9531e).fillTriangle(3, 44, 31, 44, 17, 2);
      g.fillStyle(0xf0a23b).fillTriangle(8, 44, 26, 44, 17, 14);
      g.fillStyle(0xffd56a).fillTriangle(12, 44, 22, 44, 17, 26);
    },
  },
  hearth: {
    w: 70, h: 52,
    draw: (g) => {
      g.fillStyle(0x3a2414).fillEllipse(35, 40, 50, 16);
      g.fillStyle(0x6b6358).fillCircle(16, 38, 8).fillCircle(54, 38, 8).fillCircle(35, 46, 8);
      g.fillStyle(0x7a3f22).fillEllipse(35, 24, 34, 28);
      g.fillStyle(0x5c2e18).fillEllipse(35, 12, 26, 8);
    },
  },
  dock: {
    w: 90, h: 130,
    draw: (g) => {
      g.fillStyle(0x4a3020).fillRect(8, 20, 8, 110).fillRect(74, 20, 8, 110);
      g.fillStyle(0x8a5a2e).fillRect(4, 0, 82, 108);
      g.lineStyle(2, 0x6a4220);
      for (let i = 1; i < 9; i++) g.lineBetween(4, i * 12, 86, i * 12);
    },
  },
  clay_patch: {
    w: 110, h: 46,
    draw: (g) => {
      g.fillStyle(0x8e6a52).fillEllipse(55, 24, 104, 38);
      g.fillStyle(0xa98468).fillEllipse(44, 20, 54, 18).fillEllipse(74, 28, 40, 14);
      g.fillStyle(0x6e4e3a).fillEllipse(60, 24, 16, 8);
    },
  },
  woodpile: {
    w: 70, h: 40,
    draw: (g) => {
      g.fillStyle(0x000000, 0.2).fillEllipse(35, 34, 60, 10);
      const logs = [[16, 28], [34, 28], [52, 28], [25, 18], [43, 18], [34, 9]];
      for (const [x, y] of logs) { g.fillStyle(0x6a4220).fillCircle(x, y, 9); g.fillStyle(0xb98a5a).fillCircle(x, y, 5); }
    },
  },
  canoe: {
    w: 150, h: 92,
    draw: (g) => {
      g.fillStyle(0x000000, 0.2).fillEllipse(75, 84, 140, 12);
      g.fillStyle(0x5c3c22).fillPoints([{ x: 2, y: 66 }, { x: 148, y: 66 }, { x: 130, y: 82 }, { x: 20, y: 82 }], true);
      g.fillStyle(0x7a5230).fillRect(8, 64, 134, 5);
      // the player, seated, with a paddle
      g.fillStyle(0x2b3f8c).fillRect(62, 46, 22, 20);
      g.fillStyle(SKIN).fillRect(66, 30, 14, 16).fillCircle(73, 22, 8);
      g.fillStyle(HAIR).fillEllipse(73, 17, 17, 8);
      g.lineStyle(3, 0x4a3020).lineBetween(96, 26, 70, 88);
      g.fillStyle(0x4a3020).fillEllipse(70, 88, 8, 14);
    },
  },
  canoe_moored: {
    w: 130, h: 30,
    draw: (g) => {
      g.fillStyle(0x5c3c22).fillPoints([{ x: 2, y: 6 }, { x: 128, y: 6 }, { x: 112, y: 24 }, { x: 18, y: 24 }], true);
      g.fillStyle(0x3a2414).fillRect(14, 8, 102, 6);
    },
  },
  ripple: { w: 26, h: 6, draw: (g) => { g.lineStyle(2, 0xffffff, 0.35).beginPath().moveTo(1, 5).lineTo(13, 1).lineTo(25, 5).strokePath(); } },
  marker: {
    w: 26, h: 34,
    draw: (g) => {
      g.fillStyle(0x2a1a0d).fillTriangle(1, 3, 25, 3, 13, 33);
      g.fillStyle(0xf0a23b).fillTriangle(5, 5, 21, 5, 13, 27);
    },
  },
};

/** Soft radial glow, used for firelight. */
export function makeGlow(scene, key, size = 256, rgb = '255,160,70') {
  const tex = scene.textures.createCanvas(key, size, size);
  const ctx = tex.getContext();
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, `rgba(${rgb},0.9)`);
  grad.addColorStop(0.4, `rgba(${rgb},0.35)`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  tex.refresh();
}

/** Wrap a Graphics object so every coordinate is multiplied by k (for drawing at reduced resolution). */
export function scaled(g, k) {
  const S = (n) => n * k;
  const w = {
    fillStyle: (c, a) => { g.fillStyle(c, a); return w; },
    lineStyle: (lw, c, a) => { g.lineStyle(S(lw), c, a); return w; },
    fillRect: (x, y, ww, hh) => { g.fillRect(S(x), S(y), S(ww), S(hh)); return w; },
    fillEllipse: (x, y, ww, hh) => { g.fillEllipse(S(x), S(y), S(ww), S(hh)); return w; },
    fillCircle: (x, y, r) => { g.fillCircle(S(x), S(y), S(r)); return w; },
    lineBetween: (a, b, c, d) => { g.lineBetween(S(a), S(b), S(c), S(d)); return w; },
  };
  return w;
}

/** The ground: grass, swept-earth yards, laterite paths, the square, the river and forest edge. */
export function drawGround(g, world) {
  const { width: W, height: H, riverY } = world;
  g.fillStyle(0x6e9a3a).fillRect(0, 0, W, H);
  // grass texture
  for (let i = 0; i < 420; i++) {
    const x = (i * 157) % W, y = (i * 89 + (i % 7) * 31) % riverY;
    g.fillStyle(i % 3 ? 0x618a32 : 0x7aa844, 0.9).fillRect(x, y, 3, 7);
  }
  for (let i = 0; i < 40; i++) g.fillStyle(0x64913a, 0.6).fillEllipse((i * 431) % W, (i * 257) % riverY, 160, 70);
  // swept compound yards
  for (const b of world.buildings) {
    if (b.kind === 'stall') continue;
    g.fillStyle(0xc9925a, 0.85).fillEllipse(b.x, b.y + 40, 260, 120);
  }
  // paths
  g.fillStyle(0xc98a52);
  for (const path of world.paths) {
    for (let i = 0; i < path.length - 1; i++) {
      const [x1, y1] = path[i], [x2, y2] = path[i + 1];
      const steps = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 12);
      for (let s = 0; s <= steps; s++) g.fillCircle(x1 + ((x2 - x1) * s) / steps, y1 + ((y2 - y1) * s) / steps, 22);
    }
  }
  // village square and market ground
  const sq = world.places.square;
  g.fillStyle(0xd09a62).fillEllipse(sq.x, sq.y + 20, 360, 200);
  g.fillStyle(0xc98a52).fillEllipse(1640, 860, 340, 150);
  // forest along the north edge
  for (let i = 0; i < 28; i++) g.fillStyle(i % 2 ? 0x2f5a22 : 0x3a6b28).fillCircle(i * 72, 40 + (i % 3) * 22, 80);
  // river, bank and mangroves
  g.fillStyle(0xa7773f).fillRect(0, riverY - 18, W, 22);
  g.fillStyle(0x2c6f8f).fillRect(0, riverY, W, H - riverY);
  g.fillStyle(0x24607d).fillRect(0, riverY + 70, W, H - riverY - 70);
  for (let i = 0; i < 18; i++) {
    const x = 40 + i * 112 + (i % 2) * 30;
    if (Math.abs(x - 780) < 90 || Math.abs(x - 330) < 90) continue;
    g.fillStyle(0x2a4f24).fillEllipse(x, riverY - 4, 70, 26);
    g.lineStyle(2, 0x3a2a18);
    for (let k = -2; k <= 2; k++) g.lineBetween(x + k * 10, riverY, x + k * 13, riverY + 16);
  }
}
