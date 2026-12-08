"""Cut the drawn walk strips (art-src/walk/player_walk_<view>_src.*: 8 figures in one row on a flat
grey background) into game strips: background removed, every frame the same size, feet on one
baseline, the body centred so nothing jitters, scaled to the player's sprite height.

    python3 scripts/cut_walk_strips.py
Writes assets/sprites/chr_player_walk_<view>.png/.webp and prints each strip's frame size.
"""
import glob
import os

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FRAMES = 8
TARGET_H = 707  # chr_player.png height: the walk frames match the standing picture
PAD = 12        # room around the figure inside each frame


def cut(src):
    im = Image.open(src).convert('RGB')
    a = np.asarray(im).astype(int)
    bgc = np.median(np.concatenate([a[:6].reshape(-1, 3), a[-6:].reshape(-1, 3)]), axis=0)
    diff = np.abs(a - bgc).max(2)
    fg = diff > 22
    fg = ndimage.binary_opening(fg, iterations=1)
    # fill only small holes (specks inside the figure); larger enclosed gaps, between the legs or
    # between an arm and the body, are background and stay clear
    holes = ndimage.binary_fill_holes(fg) & ~fg
    hl, hn = ndimage.label(holes)
    if hn:
        hs = ndimage.sum(holes, hl, range(1, hn + 1))
        fg |= np.isin(hl, [i + 1 for i, v in enumerate(hs) if v < 250])
    lab, n = ndimage.label(fg)
    sizes = ndimage.sum(fg, lab, range(1, n + 1))
    keep = [i + 1 for i, s in enumerate(sizes) if s > 3000]
    fg = np.isin(lab, keep)
    alpha = Image.fromarray((fg * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(0.8))
    rgba = im.copy()
    rgba.putalpha(alpha)
    # figures: split the columns into FRAMES groups at the emptiest gaps
    cols = fg.sum(0)
    xs = np.where(cols > 0)[0]
    gaps = []
    for x0, x1 in zip(xs[:-1], xs[1:]):
        if x1 - x0 > 1:
            gaps.append((x1 - x0, (x0 + x1) // 2))
    cuts = sorted(c for _, c in sorted(gaps, reverse=True)[:FRAMES - 1])
    if len(cuts) != FRAMES - 1:
        # figures overlapping in x: fall back to equal slots
        w = im.width / FRAMES
        cuts = [int(w * i) for i in range(1, FRAMES)]
    edges = [0] + cuts + [im.width]
    figs = []
    for x0, x1 in zip(edges[:-1], edges[1:]):
        sub = fg[:, x0:x1]
        ys, xs_ = np.where(sub)
        top, bot = ys.min(), ys.max()
        # body centre: the middle of the torso rows (stable, unlike feet and arms)
        t0, t1 = top + int((bot - top) * 0.18), top + int((bot - top) * 0.45)
        cx = x0 + np.where(sub[t0:t1].any(0))[0].mean()
        figs.append(dict(x0=x0, x1=x1, top=top, bot=bot, cx=cx))
    return rgba, figs


def match_colours(rgba, ref_path):
    """Give the drawn frames the standing picture's colour and contrast (per channel mean and spread
    over the figure), so he doesn't change look between walking and standing."""
    ref = np.asarray(Image.open(ref_path).convert('RGBA')).astype(float)
    a = np.asarray(rgba).astype(float)
    rm, am = ref[..., 3] > 200, a[..., 3] > 200
    out = a.copy()
    for c in range(3):
        mu_r, sd_r = ref[..., c][rm].mean(), ref[..., c][rm].std()
        mu_a, sd_a = a[..., c][am].mean(), a[..., c][am].std()
        out[..., c] = np.clip((a[..., c] - mu_a) * (sd_r / sd_a) + mu_r, 0, 255)
    return Image.fromarray(out.astype('uint8'), 'RGBA')


def build(view, src):
    rgba, figs = cut(src)
    rgba = match_colours(rgba, os.path.join(ROOT, 'assets', 'sprites', 'chr_player.png'))
    hmed = float(np.median([f['bot'] - f['top'] for f in figs]))
    s = TARGET_H / hmed
    left = max(f['cx'] - f['x0'] for f in figs)
    right = max(f['x1'] - f['cx'] for f in figs)
    up = max(max(f['bot'] - f['top'] for f in figs), hmed)
    fw = int((left + right) * s) + 2 * PAD
    fh = int(up * s) + PAD
    out = Image.new('RGBA', (fw * FRAMES, fh), (0, 0, 0, 0))
    for i, f in enumerate(figs):
        crop = rgba.crop((f['x0'], 0, f['x1'], f['bot'] + 1))
        crop = crop.resize((max(1, round(crop.width * s)), max(1, round(crop.height * s))), Image.LANCZOS)
        # feet on the frame's bottom edge, body centre on the frame's centre line
        ox = i * fw + fw // 2 - round((f['cx'] - f['x0']) * s)
        oy = fh - crop.height
        out.alpha_composite(crop, (ox, oy)) if ox >= 0 else out.paste(crop, (ox, oy), crop)
    dst = os.path.join(ROOT, 'assets', 'sprites', f'chr_player_walk_{view}')
    out.save(dst + '.png')
    out.save(dst + '.webp', quality=88, method=6)
    print(view, 'frame', fw, 'x', fh, 'scale', round(s, 3))


for v in ('side', 'front', 'back'):
    build(v, glob.glob(os.path.join(ROOT, 'art-src', 'walk', f'player_walk_{v}_src.*'))[0])
