#!/usr/bin/env python3
"""
Builds the reusable articulated Qudo Owl torso rig in mascots/main/rig/:
  - Strips static baked exterior arms & floating magnifying glass cleanly
  - Smooths the exterior alpha silhouette and ink-decontaminates the outer 6px rim
    so ZERO bright cream/white fringe pixels appear on dark backgrounds.
  - Emits torso_closed.png, torso_mid.png, torso_open.png, torso_blink.png,
    torso_eyes_blank_closed.png, torso_eyes_blank_mid.png, torso_eyes_blank_open.png,
    rig.json, and rig_check.png.
"""
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw

SRC = Path("mascots/main/cutout/front_bust.png")
OUT_DIR = Path("mascots/main/rig")
OUT_DIR.mkdir(parents=True, exist_ok=True)

SCALE = 3
INK_RGB = (30, 25, 21)
INK = (*INK_RGB, 255)
VEST_TEAL = (29, 73, 78, 255)
MOUTH_DARK = (43, 19, 20, 255)
TONGUE_CORAL = (217, 88, 78, 255)
BEAK_GOLD = (203, 148, 56, 255)

base = Image.open(SRC).convert("RGBA")
w, h = base.size
up = base.resize((w * SCALE, h * SCALE), Image.Resampling.LANCZOS)
arr = np.array(up)
H, W = arr.shape[:2]

r = arr[:, :, 0].astype(int)
g = arr[:, :, 1].astype(int)
b = arr[:, :, 2].astype(int)
a = arr[:, :, 3]

is_vest = (a > 180) & (b > r + 10) & (g > r + 10) & (b < 140)
is_bow = (a > 180) & (r > 95) & (g < 75) & (b < 85)
is_torso_core = is_vest | is_bow

Y_BODY = 126 * SCALE  # 378 (safely below chin/neck join so collar stays solid!)
raw_l, raw_r = {}, {}
for y in range(Y_BODY, H):
    xs = np.where(is_torso_core[y])[0]
    xs = xs[(xs >= 106) & (xs <= 408)]
    if len(xs) >= 12:
        raw_l[y] = int(xs.min())
        raw_r[y] = int(xs.max())

ys_valid = sorted(raw_l.keys())
y_max_v = ys_valid[-1]
all_ys = np.arange(Y_BODY, H)
interp_l = np.interp(all_ys, ys_valid, [raw_l[y] for y in ys_valid])
interp_r = np.interp(all_ys, ys_valid, [raw_r[y] for y in ys_valid])

lower_r_idx = [i for i, y in enumerate(all_ys) if 495 <= y <= 575]
target_r_shoulder = float(np.percentile([interp_r[i] for i in lower_r_idx], 80)) if lower_r_idx else 396.0
lower_l_idx = [i for i, y in enumerate(all_ys) if 440 <= y <= 580]
target_l_wall = float(np.percentile([interp_l[i] for i in lower_l_idx], 20)) if lower_l_idx else 112.0

armless = arr.copy()
left_pts = []
right_pts = []
for idx, y in enumerate(all_ys):
    if y <= y_max_v + 12:
        xl = max(int(round(interp_l[idx])) - 5, int(round(target_l_wall)) - 8)
        xr = int(round(interp_r[idx])) + 5
        if 370 <= y <= 495:
            smooth_xr = int(round(max(xr, target_r_shoulder - (495 - y) * 0.08)))
            fill_start = max(0, xr - 14)
            for x in range(fill_start, smooth_xr + 1):
                if 0 <= x < W:
                    pr, pg, pb, pa = [int(v) for v in armless[y, x]]
                    is_shirt_center = (x < 330)
                    if pa < 250 or (not is_shirt_center and (pr > 150 or (pr < 65 and pg < 65 and pb < 65))):
                        armless[y, x] = VEST_TEAL
            xr = smooth_xr
        armless[y, :max(0, xl), 3] = 0
        armless[y, min(W, xr + 1):, 3] = 0
        if Y_BODY + 12 <= y <= y_max_v - 16:
            left_pts.append([xl + 3, int(y)])
            right_pts.append([xr - 3, int(y)])
    else:
        armless[y, :, 3] = 0

# Clear right-side magnifying glass & arm above Y_BODY
armless[200:Y_BODY + 20, 468:, 3] = 0

# Keep only main connected component
opaque = (armless[:, :, 3] > 20).astype(np.uint8)
num_cc, cc_labels, stats, _ = cv2.connectedComponentsWithStats(opaque, connectivity=8)
if num_cc > 1:
    main_label = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    armless[cc_labels != main_label, 3] = 0

# Draw silky-smooth anti-aliased ink polylines along vest sides
if len(left_pts) >= 4:
    cv2.polylines(armless, [np.array(left_pts, dtype=np.int32)], False, INK, thickness=9, lineType=cv2.LINE_AA)
if len(right_pts) >= 4:
    cv2.polylines(armless, [np.array(right_pts, dtype=np.int32)], False, INK, thickness=9, lineType=cv2.LINE_AA)

# Smooth exterior alpha silhouette & ink-decontaminate outer 6px rim (zero cream fringe on dark BG!)
mask_bin = (armless[:, :, 3] > 80).astype(np.uint8) * 255
k3 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
mask_closed = cv2.morphologyEx(mask_bin, cv2.MORPH_CLOSE, k3)
mask_eroded = cv2.erode(mask_closed, k3, iterations=1)
blur = cv2.GaussianBlur(mask_eroded.astype(np.float32), (5, 5), 1.1)
new_alpha = np.clip((blur - 95.0) / 85.0, 0.0, 1.0) * 255.0
new_alpha = np.where(new_alpha < 6.0, 0.0, new_alpha).astype(np.uint8)

k11 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (11, 11))
inner_core = cv2.erode((new_alpha > 10).astype(np.uint8), k11) > 0
outer_rim = (new_alpha > 0) & (~inner_core)

# Snap any bright cream-compressed webp fringe or semi-transparent edge pixels in outer rim to pure INK_RGB
rgb_float = armless[:, :, :3].astype(np.float32)
brightness = rgb_float.mean(axis=2)
decontaminate = outer_rim & ((new_alpha < 248) | (brightness > 55.0))
armless[decontaminate, 0] = INK_RGB[0]
armless[decontaminate, 1] = INK_RGB[1]
armless[decontaminate, 2] = INK_RGB[2]
armless[:, :, 3] = new_alpha

up_armless = Image.fromarray(armless, mode="RGBA")
cream_sample = arr[103 * SCALE, 91 * SCALE, :3]
CREAM = (int(cream_sample[0]), int(cream_sample[1]), int(cream_sample[2]), 255)
CX = round(91.0 * SCALE)  # 273


def erase_smile(draw: ImageDraw.ImageDraw):
    draw.ellipse([CX - 42, 260, CX + 42, 298], fill=CREAM)


def restore_upper_beak_tip(img: Image.Image) -> Image.Image:
    orig_arr = np.array(up_armless)
    cur_arr = np.array(img)
    y0, y1 = 234, 271
    x0, x1 = 258, 289
    patch = orig_arr[y0:y1, x0:x1]
    pr, pg, pb = patch[:, :, 0].astype(int), patch[:, :, 1].astype(int), patch[:, :, 2].astype(int)
    is_gold = (pr > 135) & (pg > 85) & (pb < 95)
    yy, xx = np.mgrid[y0:y1, x0:x1]
    dx = np.abs(xx - CX)
    max_dx = np.maximum(2, (271 - yy) * 0.48)
    in_beak_cone = (dx <= max_dx) & (pr < 95) & (pg < 95) & (pb < 95)
    keep = is_gold | in_beak_cone
    cur_arr[y0:y1, x0:x1][keep] = patch[keep]
    return Image.fromarray(cur_arr, mode="RGBA")


def make_mid() -> Image.Image:
    im = up_armless.copy()
    d = ImageDraw.Draw(im)
    erase_smile(d)
    d.ellipse([CX - 22, 265, CX + 22, 296], fill=MOUTH_DARK, outline=INK, width=5)
    d.pieslice([CX - 15, 276, CX + 15, 295], start=0, end=180, fill=TONGUE_CORAL)
    d.ellipse([CX - 22, 265, CX + 22, 296], outline=INK, width=5)
    return restore_upper_beak_tip(im)


def make_open() -> Image.Image:
    im = up_armless.copy()
    d = ImageDraw.Draw(im)
    erase_smile(d)
    d.ellipse([CX - 26, 264, CX + 26, 314], fill=MOUTH_DARK, outline=INK, width=5)
    d.ellipse([CX - 16, 292, CX + 16, 312], fill=TONGUE_CORAL)
    d.chord([CX - 18, 296, CX + 18, 316], start=15, end=165, fill=BEAK_GOLD)
    d.ellipse([CX - 26, 264, CX + 26, 314], outline=INK, width=5)
    return restore_upper_beak_tip(im)


def make_blink() -> Image.Image:
    im = up_armless.copy()
    d = ImageDraw.Draw(im)
    for ecx in (211, 332):
        ecy = 194
        d.ellipse([ecx - 34, ecy - 34, ecx + 34, ecy + 34], fill=(248, 245, 236, 255))
        d.arc([ecx - 24, ecy - 10, ecx + 24, ecy + 18], start=195, end=345, fill=INK, width=7)
    return im


def make_eyes_blank(img: Image.Image) -> Image.Image:
    """Fills the interior pupil/iris region inside both round lenses with clean warm sclera white
    while preserving the brass glasses frames, outer eye contour, and turquoise monocle glint."""
    arr_out = np.array(img).copy()
    H_img, W_img = arr_out.shape[:2]
    yy, xx = np.mgrid[0:H_img, 0:W_img]
    pr = arr_out[:, :, 0].astype(int)
    pg = arr_out[:, :, 1].astype(int)
    pb = arr_out[:, :, 2].astype(int)
    # Protect brass lens frames and the turquoise monocle glint on top-right of right lens
    is_turquoise = (pb > pr + 12) & (pg > pr + 12)
    is_brass = (pr > 135) & (pg > 85) & ((pr - pb) > 28)

    for ecx, ecy, rad in ((212, 202, 24.5), (334, 206, 24.5)):
        dist2 = (xx - ecx) ** 2 + (yy - ecy) ** 2
        inside = (dist2 <= rad ** 2) & (~is_turquoise) & (~is_brass)
        arr_out[inside] = (250, 248, 242, 255)
    return Image.fromarray(arr_out, mode="RGBA")


closed_im = up_armless
mid_im = make_mid()
open_im = make_open()
blink_im = make_blink()

eyes_blank_closed_im = make_eyes_blank(closed_im)
eyes_blank_mid_im = make_eyes_blank(mid_im)
eyes_blank_open_im = make_eyes_blank(open_im)

closed_im.save(OUT_DIR / "torso_closed.png")
mid_im.save(OUT_DIR / "torso_mid.png")
open_im.save(OUT_DIR / "torso_open.png")
blink_im.save(OUT_DIR / "torso_blink.png")
eyes_blank_closed_im.save(OUT_DIR / "torso_eyes_blank_closed.png")
eyes_blank_mid_im.save(OUT_DIR / "torso_eyes_blank_mid.png")
eyes_blank_open_im.save(OUT_DIR / "torso_eyes_blank_open.png")

y_sh = 138 * SCALE  # 414
sh_idx = y_sh - Y_BODY
left_sh_x = int(round(max(interp_l[sh_idx], target_l_wall - 4))) + 6
right_sh_x = int(round(max(interp_r[sh_idx], target_r_shoulder - (495 - y_sh) * 0.08))) - 6

rig_meta = {
    "width": W,
    "height": H,
    "headCenter": [round(CX / W, 4), round(190 / H, 4)],
    "leftEye": [round(212 / W, 4), round(202 / H, 4)],
    "rightEye": [round(334 / W, 4), round(206 / H, 4)],
    "eyeRadius": round(31 / H, 4),
    "leftShoulder": [round(left_sh_x / W, 4), round(y_sh / H, 4)],
    "rightShoulder": [round(right_sh_x / W, 4), round(y_sh / H, 4)],
    "colors": {
        "ink": "#1E1915",
        "sleeveCream": "#FAF4E6",
        "sleeveShade": "#E8DFC8",
        "featherBrown": "#B56E3D",
        "featherShade": "#92552C",
        "brass": "#D4A843",
        "lens": "#DCEEF2"
    }
}
(OUT_DIR / "rig.json").write_text(json.dumps(rig_meta, indent=2) + "\n", encoding="utf-8")

# Render QA contact sheet on exact #090C16 dark navy background
panels = [
    ("CLOSED", closed_im),
    ("MID", mid_im),
    ("OPEN", open_im),
    ("BLINK", blink_im),
    ("EYES_BLANK", eyes_blank_closed_im),
]
sheet = Image.new("RGBA", (W * len(panels), H), (9, 12, 22, 255))
for idx, (label, sp) in enumerate(panels):
    sheet.paste(sp, (idx * W, 0), sp)
    d = ImageDraw.Draw(sheet)
    d.text((idx * W + 20, 14), label, fill=(255, 255, 255, 255))
sheet.save(OUT_DIR / "rig_check.png")

# Verify bright_fringe == 0
chk = np.array(closed_im)
ca = chk[:, :, 3]
semi = (ca > 5) & (ca < 245)
bright = int(((chk[semi, 0] > 140) & (chk[semi, 1] > 130)).sum()) if semi.any() else 0
print(json.dumps({"rig": rig_meta, "semi_edge_px": int(semi.sum()), "bright_fringe": bright}, indent=2))
if bright != 0:
    raise SystemExit(f"Expected bright_fringe == 0, got {bright}")
