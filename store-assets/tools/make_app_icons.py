#!/usr/bin/env python3
"""Make the iPhone/iPad and Android icons and launch screens from the
HarmonieMD icon (app/Resources/icon.png), replacing Capacitor's placeholders.

    python3 store-assets/tools/make_app_icons.py      (from the repo root)
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "app/Resources/icon.png"
WEB = ROOT / "web"
GREEN = (32, 76, 59)          # #204C3B, the icon's background
INK = (247, 246, 242)         # the glyph's colour

src = Image.open(SRC).convert("RGBA")
W = src.width

# ---- the glyph on its own (white strokes, transparent elsewhere) ----------------
def glyph_layer():
    out = Image.new("RGBA", src.size, (0, 0, 0, 0))
    sp, op = src.load(), out.load()
    for y in range(src.height):
        for x in range(src.width):
            r, g, b, a = sp[x, y]
            if a == 0:
                continue
            t = max(0.0, min(1.0, (r - GREEN[0]) / (INK[0] - GREEN[0])))
            if t > 0.02:
                op[x, y] = (*INK, int(255 * t * a / 255))
    return out

glyph = glyph_layer()
bbox = glyph.getbbox()
g_crop = glyph.crop(bbox)
g_frac = max(g_crop.width, g_crop.height) / W      # glyph size as a share of the icon


def full_bleed(size):
    """Square, no transparency, no rounded corners: iOS masks it itself."""
    im = Image.new("RGB", (W, W), GREEN)
    im.paste(src, (0, 0), src)                     # corners fall back to the same green
    return im.resize((size, size), Image.LANCZOS)


def centred_glyph(canvas, frac, bg=None):
    """The glyph, `frac` of the canvas wide/tall, centred."""
    im = Image.new("RGBA", (canvas, canvas), bg + (255,) if bg else (0, 0, 0, 0))
    s = int(canvas * frac)
    ratio = s / max(g_crop.width, g_crop.height)
    g = g_crop.resize((max(1, int(g_crop.width * ratio)), max(1, int(g_crop.height * ratio))), Image.LANCZOS)
    im.alpha_composite(g, ((canvas - g.width) // 2, (canvas - g.height) // 2))
    return im


# ---- iOS ----------------------------------------------------------------------
ios = WEB / "ios/App/App/Assets.xcassets"
full_bleed(1024).save(ios / "AppIcon.appiconset/AppIcon-512@2x.png", optimize=True)
splash = centred_glyph(2732, 0.13, GREEN).convert("RGB")
for name in ["splash-2732x2732.png", "splash-2732x2732-1.png", "splash-2732x2732-2.png"]:
    splash.save(ios / "Splash.imageset" / name, optimize=True)

# ---- Android --------------------------------------------------------------------
res = WEB / "android/app/src/main/res"
dens = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}
for d, k in dens.items():
    # Adaptive foreground: 108dp canvas, the visible icon is the middle 72dp.
    centred_glyph(int(108 * k), g_frac * 72 / 108).save(res / f"mipmap-{d}/ic_launcher_foreground.png", optimize=True)
    # Older Androids: a rounded square and a circle.
    n = int(48 * k)
    sq = full_bleed(n * 4).convert("RGBA")
    m = Image.new("L", sq.size, 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, sq.width - 1, sq.height - 1], radius=int(sq.width * 0.2), fill=255)
    sq.putalpha(m)
    sq.resize((n, n), Image.LANCZOS).save(res / f"mipmap-{d}/ic_launcher.png", optimize=True)
    c = full_bleed(n * 4).convert("RGBA")
    m = Image.new("L", c.size, 0)
    ImageDraw.Draw(m).ellipse([0, 0, c.width - 1, c.height - 1], fill=255)
    c.putalpha(m)
    c.resize((n, n), Image.LANCZOS).save(res / f"mipmap-{d}/ic_launcher_round.png", optimize=True)

# Launch screens (before Android 12; 12+ draws the icon on the theme's colour).
for folder in sorted(res.glob("drawable*")):
    p = folder / "splash.png"
    if not p.exists():
        continue
    w, h = Image.open(p).size
    canvas = Image.new("RGB", (w, h), GREEN)
    g = centred_glyph(min(w, h), 0.28).convert("RGBA")
    canvas.paste(g, ((w - g.width) // 2, (h - g.height) // 2), g)
    canvas.save(p, optimize=True)

(res / "values/ic_launcher_background.xml").write_text(
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#204C3B</color>\n</resources>\n')

# The welcome screen in the app shows the icon too.
full_bleed(256).save(WEB / "public/app-icon.png", optimize=True)
print("icons and launch screens written")
