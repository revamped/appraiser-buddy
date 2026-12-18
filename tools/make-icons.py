"""Draw the app icons (a white gauge needle on the orange badge). Run: python3 appraiser/tools/make-icons.py"""
import math, os
from PIL import Image, ImageDraw

BG, ACC, INK = (20, 32, 46), (232, 89, 12), (255, 255, 255)
OUT = os.path.join(os.path.dirname(__file__), '..', 'icons')


def icon(size, scale, rounded):
    s = size * 4
    img = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if rounded:
        d.rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * 0.22), fill=BG)
    else:
        d.rectangle([0, 0, s, s], fill=BG)
    c, r = s / 2, s * scale / 2
    w = max(4, int(s * 0.06))
    d.ellipse([c - r, c - r, c + r, c + r], fill=ACC)
    # gauge arc and ticks
    ar = r * 0.72
    d.arc([c - ar, c - ar, c + ar, c + ar], 150, 390, fill=INK, width=w)
    for a in range(150, 391, 40):
        t = math.radians(a)
        d.line([(c + ar * 0.78 * math.cos(t), c + ar * 0.78 * math.sin(t)), (c + ar * math.cos(t), c + ar * math.sin(t))], fill=INK, width=max(3, w // 2))
    # needle
    t = math.radians(300)
    d.line([(c, c), (c + ar * 0.85 * math.cos(t), c + ar * 0.85 * math.sin(t))], fill=INK, width=w)
    d.ellipse([c - w, c - w, c + w, c + w], fill=INK)
    # check mark below
    d.line([(c - r * 0.25, c + r * 0.42), (c - r * 0.07, c + r * 0.58), (c + r * 0.28, c + r * 0.3)], fill=INK, width=w, joint='curve')
    return img.resize((size, size), Image.LANCZOS)


os.makedirs(OUT, exist_ok=True)
icon(192, 0.86, False).save(os.path.join(OUT, 'icon-192.png'))
icon(512, 0.86, False).save(os.path.join(OUT, 'icon-512.png'))
icon(512, 0.66, False).save(os.path.join(OUT, 'icon-maskable-512.png'))
icon(180, 0.84, False).save(os.path.join(OUT, 'apple-touch-icon.png'))
icon(64, 0.9, True).save(os.path.join(OUT, 'favicon.png'))
