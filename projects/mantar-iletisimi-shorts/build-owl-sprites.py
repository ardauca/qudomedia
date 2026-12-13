#!/usr/bin/env python3
"""
Builds 3x upscaled (675x744), zero-drift presenter sprites for Qudo Owl:
  - owl_closed.png
  - owl_mid.png
  - owl_open.png
  - owl_blink.png
  - owl_states_check.png (4-up QA contact sheet)
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

SRC = Path("mascots/main/cutout/front_bust.png")
OUT_DIR = Path("projects/mantar-iletisimi-shorts/sprites")
OUT_DIR.mkdir(parents=True, exist_ok=True)

SCALE = 3
INK = (30, 25, 21, 255)
MOUTH_DARK = (43, 19, 20, 255)
TONGUE_CORAL = (217, 88, 78, 255)
BEAK_GOLD = (203, 148, 56, 255)

base = Image.open(SRC).convert("RGBA")
w, h = base.size
up = base.resize((w * SCALE, h * SCALE), Image.Resampling.LANCZOS)
arr = np.array(up)

# Sample exact warm cream color below smile on upscaled image (x ~ 91*3, y ~ 103*3)
cream_sample = arr[103 * SCALE, 91 * SCALE, :3]
CREAM = (int(cream_sample[0]), int(cream_sample[1]), int(cream_sample[2]), 255)

CX = round(91.0 * SCALE)  # 273


def erase_smile(draw: ImageDraw.ImageDraw):
    """Cover original closed-mouth dark smile arc completely without touching chin or glasses."""
    draw.ellipse([CX - 42, 260, CX + 42, 298], fill=CREAM)


def restore_upper_beak_tip(img: Image.Image):
    """Re-composite ONLY the golden upper beak and its tight outline (not the old smile curve)."""
    orig_arr = np.array(up)
    cur_arr = np.array(img)
    # Upper beak spans roughly y=[234..271], x=[258..288]
    y0, y1 = 234, 271
    x0, x1 = 258, 289
    patch = orig_arr[y0:y1, x0:x1]
    r, g, b = patch[:, :, 0].astype(int), patch[:, :, 1].astype(int), patch[:, :, 2].astype(int)
    # Keep golden beak pixels; also keep dark ink strictly above y=268 and inside narrow beak cone
    is_gold = (r > 135) & (g > 85) & (b < 95)
    yy, xx = np.mgrid[y0:y1, x0:x1]
    dx = np.abs(xx - CX)
    # Narrow triangular beak cone mask narrowing toward tip at y=270
    max_dx = np.maximum(2, (271 - yy) * 0.48)
    in_beak_cone = (dx <= max_dx) & (r < 95) & (g < 95) & (b < 95)
    keep = is_gold | in_beak_cone
    cur_arr[y0:y1, x0:x1][keep] = patch[keep]
    return Image.fromarray(cur_arr, mode="RGBA")


def make_mid() -> Image.Image:
    im = up.copy()
    d = ImageDraw.Draw(im)
    erase_smile(d)
    # Mid open mouth cavity right below beak tip
    d.ellipse([CX - 22, 265, CX + 22, 296], fill=MOUTH_DARK, outline=INK, width=5)
    # Tongue highlight at bottom of mouth
    d.pieslice([CX - 15, 276, CX + 15, 295], start=0, end=180, fill=TONGUE_CORAL)
    # Re-stroke clean outline
    d.ellipse([CX - 22, 265, CX + 22, 296], outline=INK, width=5)
    return restore_upper_beak_tip(im)


def make_open() -> Image.Image:
    im = up.copy()
    d = ImageDraw.Draw(im)
    erase_smile(d)
    # Open expressive mouth staying cleanly above chin outline (y < 332)
    d.ellipse([CX - 26, 264, CX + 26, 314], fill=MOUTH_DARK, outline=INK, width=5)
    # Warm coral tongue
    d.ellipse([CX - 16, 292, CX + 16, 312], fill=TONGUE_CORAL)
    # Subtle lower golden beak lip at bottom rim
    d.chord([CX - 18, 296, CX + 18, 316], start=15, end=165, fill=BEAK_GOLD)
    d.ellipse([CX - 26, 264, CX + 26, 314], outline=INK, width=5)
    return restore_upper_beak_tip(im)


def make_blink() -> Image.Image:
    im = up.copy()
    d = ImageDraw.Draw(im)
    # Cover pupils inside glasses without touching brass rims
    for ecx in (211, 332):
        ecy = 194
        d.ellipse([ecx - 34, ecy - 34, ecx + 34, ecy + 34], fill=(248, 245, 236, 255))
        d.arc([ecx - 24, ecy - 10, ecx + 24, ecy + 18], start=195, end=345, fill=INK, width=7)
    return im


closed_im = up
mid_im = make_mid()
open_im = make_open()
blink_im = make_blink()

closed_im.save(OUT_DIR / "owl_closed.png")
mid_im.save(OUT_DIR / "owl_mid.png")
open_im.save(OUT_DIR / "owl_open.png")
blink_im.save(OUT_DIR / "owl_blink.png")

# Build 4-up QA contact sheet on warm paper background
cw, ch = closed_im.size
sheet = Image.new("RGBA", (cw * 4, ch), (235, 231, 225, 255))
for idx, (label, sp) in enumerate([("CLOSED", closed_im), ("MID", mid_im), ("OPEN", open_im), ("BLINK", blink_im)]):
    sheet.paste(sp, (idx * cw, 0), sp)
    sd = ImageDraw.Draw(sheet)
    sd.text((idx * cw + 20, 14), label, fill=INK)
sheet.save(OUT_DIR / "owl_states_check.png")
print("Saved sprites to", OUT_DIR)
