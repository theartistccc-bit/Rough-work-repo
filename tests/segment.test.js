// Cutting a picture into walking pieces: every pixel lands in a piece, hands come off the cloth and
// the cloth behind them is filled in, the body continues a little behind each arm, legs take only skin.
import { describe, expect, it } from 'vitest';
import { segment, PART_NAMES } from '../src/art/segment.js';

const W = 60, H = 120;
const SKIN = [150, 100, 70], CLOTH = [30, 50, 120];
function figure() {
  const px = new Uint8ClampedArray(W * H * 4);
  const paint = (x0, x1, y0, y1, c) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const o = (y * W + x) * 4;
      px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = 255;
    }
  };
  paint(15, 45, 10, 59, SKIN); // torso
  paint(15, 45, 60, 91, CLOTH); // wrapper
  paint(5, 12, 15, 58, SKIN); paint(13, 14, 15, 24, SKIN); // left arm, joined at the shoulder
  paint(48, 55, 15, 58, SKIN); paint(46, 47, 15, 24, SKIN); // right arm
  paint(10, 20, 59, 70, SKIN); // left hand, over the cloth
  paint(18, 26, 88, 113, SKIN); paint(34, 42, 88, 113, SKIN); // legs
  paint(16, 29, 112, 118, SKIN); paint(32, 46, 112, 118, SKIN); // feet
  return px;
}
const rig = {
  size: [W, H], hipY: 60, split: 30, legTop: 88, hemBottom: 92, overlap: 0.01,
  legs: [
    { knee: [22, 92], ankle: [22, 111], heel: [17, 118], toe: [29, 118], ground: 118 },
    { knee: [38, 92], ankle: [38, 111], heel: [33, 118], toe: [45, 118], ground: 118 },
  ],
  arms: [
    { side: 'left', leg: 0, front: true, shoulder: [9, 15], elbow: [9, 38], wrist: [14, 64], top: 18, bottom: 72, skinBelow: 59,
      edge: [[18, 13], [58, 13], [59, 21], [72, 21]], fill: { from: 60, to: 71, edge: [[60, 15], [71, 15]] } },
    { side: 'right', leg: 1, front: false, shoulder: [51, 15], elbow: [51, 38], wrist: [51, 58], top: 18, bottom: 60, skinBelow: 59,
      edge: [[18, 47], [60, 47]] },
  ],
};
const px = figure();
const { parts, owner } = segment(px, W, H, rig);
const name = (x, y) => PART_NAMES[owner[y * W + x]];
const alpha = (part, x, y) => parts[part][(y * W + x) * 4 + 3];
const rgb = (part, x, y) => Array.from(parts[part].slice((y * W + x) * 4, (y * W + x) * 4 + 3));

describe('cutting a picture into walking pieces', () => {
  it('every visible pixel goes to a piece', () => {
    for (let k = 0; k < W * H; k++) if (px[k * 4 + 3] > 0) expect(owner[k]).toBeGreaterThanOrEqual(0);
  });

  it('arms split at the elbow; the shoulder stays with the body', () => {
    expect(name(8, 30)).toBe('upper0');
    expect(name(8, 50)).toBe('fore0');
    expect(name(52, 30)).toBe('upper1');
    expect(name(20, 15)).toBe('torso');
  });

  it('a hand over the cloth comes away with the arm, and the cloth behind it is filled in', () => {
    expect(name(18, 65)).toBe('fore0');
    expect(alpha('wrap0', 18, 65)).toBe(255);
    expect(rgb('wrap0', 18, 65)).toEqual(CLOTH);
    // outside the cloth's outline nothing is filled
    expect(alpha('wrap0', 11, 65)).toBe(0);
  });

  it('the body carries on a little behind each arm, so a swinging arm uncovers no gap', () => {
    expect(alpha('torso', 13, 20)).toBeGreaterThan(0);
    expect(rgb('torso', 13, 20)).toEqual(SKIN);
    expect(alpha('torso', 47, 20)).toBeGreaterThan(0);
  });

  it('legs take only skin; the wrapper keeps its hem; shins and feet split at the ankle', () => {
    expect(name(22, 89)).toBe('shin0');
    expect(name(16, 89)).toBe('wrap0'); // cloth at the hem line
    expect(name(22, 100)).toBe('shin0');
    expect(name(22, 115)).toBe('foot0');
    expect(name(40, 115)).toBe('foot1');
    expect(name(20, 70)).toBe('fore0');
    expect(name(35, 70)).toBe('wrap1');
  });

  it('pieces overlap a little at the joints so nothing opens when they bend', () => {
    // the shin continues a few rows into the foot, the torso a few rows into the wrapper
    expect(alpha('shin0', 22, 112)).toBe(255);
    expect(alpha('torso', 30, 60)).toBe(255);
  });

  it('a stray speck cut off from a limb is dropped, not left floating beside it', () => {
    const p2 = figure();
    const o = (100 * W + 28) * 4; // one skin pixel apart from the left leg, beside it
    p2[o] = 150; p2[o + 1] = 100; p2[o + 2] = 70; p2[o + 3] = 255;
    const r = segment(p2, W, H, rig);
    expect(r.owner[100 * W + 28]).toBe(-1);
  });
});
