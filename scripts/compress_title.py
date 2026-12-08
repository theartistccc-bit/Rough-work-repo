"""Make the light title image the game loads first (the pack's title.png is ~3 MB).
Run after copying a new video pack:  python3 scripts/compress_title.py"""
from PIL import Image
src = 'public/utin_video/posters/title.png'
dst = 'public/utin_video/posters/title.webp'
im = Image.open(src).convert('RGB')
im.thumbnail((1600, 900), Image.LANCZOS)
im.save(dst, 'WEBP', quality=80, method=6)
print(dst, im.size)
