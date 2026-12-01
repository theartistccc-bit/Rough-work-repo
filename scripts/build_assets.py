"""Turn the painted art in assets/raw/ into game-ready files.

    pip install "rembg[cpu]"
    python3 scripts/build_assets.py            # everything
    python3 scripts/build_assets.py bg icons   # only some steps

Steps
  cut    chr_* and por_* : remove the grey studio background (rembg, isnet-general-use),
         clean the grey fringe from soft edges, crop, save transparent PNGs to
         assets/sprites/ and assets/portraits/.
  busts  portraits for people who have a full-body painting but no portrait
         (cropped from the cut-out sprite).
  bg     bg_* : full-screen scene paintings, re-encoded as JPEG (they are photos-like,
         JPEG is 4-5x smaller than PNG and loads fast on phones).
  props  painted props cut from the scene paintings (the dugout canoe).
  icons  item icons cut from the scene paintings (round, for the barter and bag screens).
  webp   WebP copies of the PNGs; assets/manifest.json points the game at these.
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'assets', 'raw')
OUT = os.path.join(ROOT, 'assets')

SPRITE_MAX_H = 720
PORTRAIT_MAX_H = 640


def raw(name):
    for f in os.listdir(RAW):
        if f.split('.')[0] == name:
            return os.path.join(RAW, f)
    raise FileNotFoundError(name)


def decontaminate(rgba, bg_rgb):
    """Soft edge pixels are a mix of the person and the grey backdrop. Un-mix them."""
    a = rgba[..., 3:4].astype(np.float32) / 255.0
    c = rgba[..., :3].astype(np.float32)
    bg = np.array(bg_rgb, np.float32).reshape(1, 1, 3)
    soft = (a > 0.02) & (a < 0.98)
    fg = (c - (1 - a) * bg) / np.maximum(a, 0.02)
    fg = np.clip(fg, 0, 255)
    out = rgba.copy()
    m = soft[..., 0]
    out[..., :3][m] = fg[m].astype(np.uint8)
    return out


def corner_colour(img):
    a = np.array(img.convert('RGB')).astype(np.float32)
    patches = [a[:20, :20], a[:20, -20:], a[-20:, :20], a[-20:, -20:]]
    return np.median(np.concatenate([p.reshape(-1, 3) for p in patches]), axis=0)


def crop_alpha(img, pad=6, thresh=16):
    a = np.array(img)[..., 3]
    ys, xs = np.where(a > thresh)
    x0, y0 = max(0, xs.min() - pad), max(0, ys.min() - pad)
    x1, y1 = min(img.width, xs.max() + pad + 1), min(img.height, ys.max() + pad + 1)
    return img.crop((x0, y0, x1, y1))


def fit_h(img, max_h):
    if img.height <= max_h:
        return img
    return img.resize((round(img.width * max_h / img.height), max_h), Image.LANCZOS)


def valid_png(path):
    try:
        with Image.open(path) as im:
            im.load()
            return im.mode == 'RGBA' and im.height > 100
    except Exception:
        return False


def step_cut():
    from rembg import new_session, remove
    session = new_session('isnet-general-use')
    os.makedirs(os.path.join(OUT, 'sprites'), exist_ok=True)
    os.makedirs(os.path.join(OUT, 'portraits'), exist_ok=True)
    names = sorted({f.split('.')[0] for f in os.listdir(RAW) if f.startswith(('chr_', 'por_'))})
    force = os.environ.get('FORCE') == '1'
    for name in names:
        sub = 'sprites' if name.startswith('chr_') else 'portraits'
        if not force and valid_png(os.path.join(OUT, sub, f'{name}.png')):
            print('skip', name, '(already cut; FORCE=1 to redo)')
            continue
        src = Image.open(raw(name)).convert('RGB')
        bg = corner_colour(src)
        cut = np.array(remove(src, session=session))
        alpha = cut[..., 3]
        alpha[alpha < 12] = 0
        cut[..., 3] = alpha
        cut = decontaminate(cut, bg)
        img = crop_alpha(Image.fromarray(cut, 'RGBA'))
        if name.startswith('chr_'):
            img = fit_h(img, SPRITE_MAX_H)
            path = os.path.join(OUT, 'sprites', f'{name}.png')
        else:
            img = fit_h(img, PORTRAIT_MAX_H)
            path = os.path.join(OUT, 'portraits', f'{name}.png')
        tmp = path + '.part'
        img.save(tmp, format='PNG', optimize=True)
        os.replace(tmp, path)  # never leave a half-written file behind
        print('cut', name, img.size, os.path.getsize(path) // 1024, 'KB')


def step_busts():
    """Head-and-shoulders crops for people without a painted portrait."""
    for who in ['bassey', 'ekaete', 'player']:
        spr = Image.open(os.path.join(OUT, 'sprites', f'chr_{who}.png'))
        a = np.array(spr)[..., 3]
        h = spr.height
        top_rows = a[: int(h * 0.1)]
        xs = np.where(top_rows.max(axis=0) > 40)[0]
        cx = int(xs.mean()) if len(xs) else spr.width // 2
        bust_h = int(h * 0.30)
        bust_w = int(bust_h * 0.95)
        x0 = max(0, cx - bust_w // 2)
        bust = spr.crop((x0, 0, x0 + bust_w, bust_h))
        # fade the cut at the chest so it sits in the frame like the painted portraits
        fade = Image.new('L', bust.size, 255)
        d = ImageDraw.Draw(fade)
        for i in range(40):
            d.line([(0, bust.height - 40 + i), (bust.width, bust.height - 40 + i)], fill=255 - int(255 * i / 40))
        al = np.minimum(np.array(bust)[..., 3], np.array(fade))
        bust = np.array(bust)
        bust[..., 3] = al
        bust = Image.fromarray(bust, 'RGBA').resize((bust_w * 2, bust_h * 2), Image.LANCZOS)
        bust = bust.filter(ImageFilter.UnsharpMask(radius=2, percent=60, threshold=2))
        path = os.path.join(OUT, 'portraits', f'por_{who}.png')
        bust.save(path, optimize=True)
        print('bust', who, bust.size)


def step_bg():
    os.makedirs(os.path.join(OUT, 'bg'), exist_ok=True)
    for f in sorted(os.listdir(RAW)):
        if not f.startswith('bg_'):
            continue
        name = f.split('.')[0]
        img = Image.open(os.path.join(RAW, f)).convert('RGB')
        path = os.path.join(OUT, 'bg', f'{name}.jpg')
        img.save(path, quality=86, optimize=True, progressive=True)
        print('bg', name, img.size, os.path.getsize(path) // 1024, 'KB')


def poly_cut(img, poly, feather=2):
    mask = Image.new('L', img.size, 0)
    ImageDraw.Draw(mask).polygon(poly, fill=255)
    if feather:
        mask = mask.filter(ImageFilter.GaussianBlur(feather))
    out = img.convert('RGBA')
    out.putalpha(mask)
    return crop_alpha(out, pad=2, thresh=4)


def step_props():
    os.makedirs(os.path.join(OUT, 'props'), exist_ok=True)
    creek = Image.open(raw('bg_creek')).convert('RGB')
    # The dugout in the creek painting, hull only (no reflection).
    canoe = [(618, 566), (640, 556), (720, 538), (820, 510), (900, 486), (960, 462), (1000, 448), (1010, 452),
             (1008, 476), (990, 500), (950, 524), (880, 552), (800, 578), (720, 600), (660, 612), (630, 606), (620, 588)]
    poly_cut(creek, canoe, feather=1.2).save(os.path.join(OUT, 'props', 'canoe.png'), optimize=True)
    print('prop canoe')


def round_icon(img, box, size=160):
    c = img.crop(box).resize((size, size), Image.LANCZOS).convert('RGBA')
    m = Image.new('L', (size * 4, size * 4), 0)
    ImageDraw.Draw(m).ellipse((6, 6, size * 4 - 6, size * 4 - 6), fill=255)
    c.putalpha(m.resize((size, size), Image.LANCZOS))
    return c


ICONS = {
    # item id: (painting, box) -- squares cut from the scene paintings
    'yam': ('bg_market', (30, 440, 210, 620)),
    'fish': ('bg_market', (1180, 410, 1340, 570)),
    'palm_oil': ('bg_market', (275, 520, 415, 660)),
    'clay_pot': ('bg_hair_compound', (470, 640, 556, 726)),
    'raffia_mat': ('bg_hair_compound', (130, 610, 260, 740)),
}


def step_icons():
    os.makedirs(os.path.join(OUT, 'icons'), exist_ok=True)
    cache = {}
    for item, (bg, box) in ICONS.items():
        img = cache.setdefault(bg, Image.open(raw(bg)).convert('RGB'))
        round_icon(img, box).save(os.path.join(OUT, 'icons', f'{item}.png'), optimize=True)
        print('icon', item)


def step_webp():
    """WebP copies of the transparent PNGs for the game to load (4-5x smaller). The PNGs stay as the source."""
    for sub in ['sprites', 'portraits', 'props', 'icons']:
        d = os.path.join(OUT, sub)
        for f in sorted(os.listdir(d)):
            if not f.endswith('.png'):
                continue
            img = Image.open(os.path.join(d, f))
            out = os.path.join(d, f[:-4] + '.webp')
            img.save(out, 'WEBP', quality=88, method=6)
            print('webp', sub, f, os.path.getsize(out) // 1024, 'KB')


STEPS = {'cut': step_cut, 'busts': step_busts, 'bg': step_bg, 'props': step_props, 'icons': step_icons, 'webp': step_webp}

if __name__ == '__main__':
    wanted = sys.argv[1:] or list(STEPS)
    for s in wanted:
        STEPS[s]()
