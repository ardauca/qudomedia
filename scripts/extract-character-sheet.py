#!/usr/bin/env python3
"""
Extracts 13 clean transparent RGBA cutouts from mascots/main/reference_sheet.jpg:
  - hero_full.png
  - turn_front.png, turn_3q_right.png, turn_side_right.png, turn_back.png,
    turn_3q_left.png, turn_side_left.png
  - pose_researching.png, pose_note_taking.png, pose_thinking.png,
    pose_explaining.png, pose_reading.png, pose_idea.png
Also builds mascots/main/cutout/sheet_check.png on dark navy #17253B for visual QA.
"""
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw

SRC = Path("mascots/main/reference_sheet.jpg")
OUT_DIR = Path("mascots/main/cutout")
OUT_DIR.mkdir(parents=True, exist_ok=True)

BG_RGB = np.array([254.0, 243.0, 221.0], dtype=np.float32)
INK_RGB = (30, 25, 21)
UPSCALE = 3
THRESHOLD = 36.0
PAD_CROP = 6
OUT_PAD = 12

TURN_NAMES = [
    "turn_front",
    "turn_3q_right",
    "turn_side_right",
    "turn_back",
    "turn_3q_left",
    "turn_side_left",
]

POSE_NAMES = [
    "pose_researching",
    "pose_note_taking",
    "pose_thinking",
    "pose_explaining",
    "pose_reading",
    "pose_idea",
]


def detect_panel_boxes(rgb: np.ndarray, region, min_w=35, min_h=55, min_area=1200):
    x0, y0, x1, y1 = region
    sub = rgb[y0:y1, x0:x1].astype(np.float32)
    dist = np.linalg.norm(sub - BG_RGB[None, None, :], axis=2)
    fg = (dist > 34.0).astype(np.uint8)
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    fg = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, k)
    n, _, stats, _ = cv2.connectedComponentsWithStats(fg, connectivity=8)
    boxes = []
    for i in range(1, n):
        bx, by, bw, bh, area = stats[i]
        if bw >= min_w and bh >= min_h and area >= min_area:
            boxes.append((x0 + int(bx), y0 + int(by), x0 + int(bx + bw), y0 + int(by + bh)))
    boxes.sort(key=lambda b: b[0])
    return boxes


def extract_sprite(src_img: Image.Image, box, keep_bulb=False) -> Image.Image:
    W, H = src_img.size
    x0 = max(0, box[0] - PAD_CROP)
    y0 = max(0, box[1] - PAD_CROP)
    x1 = min(W, box[2] + PAD_CROP)
    y1 = min(H, box[3] + PAD_CROP)

    crop = src_img.crop((x0, y0, x1, y1)).convert("RGBA")
    cw, ch = crop.size
    up = crop.resize((cw * UPSCALE, ch * UPSCALE), Image.Resampling.LANCZOS)
    arr = np.array(up, dtype=np.uint8)

    # Sample local border cream background to absorb slight JPEG tint variance
    border = np.concatenate(
        [
            arr[:2, :, :3].reshape(-1, 3),
            arr[-2:, :, :3].reshape(-1, 3),
            arr[:, :2, :3].reshape(-1, 3),
            arr[:, -2:, :3].reshape(-1, 3),
        ],
        axis=0,
    )
    local_bg = np.median(border, axis=0).astype(np.float32)
    rgb = arr[:, :, :3].astype(np.float32)
    dist = np.linalg.norm(rgb - local_bg[None, None, :], axis=2)
    bg_cand = (dist <= THRESHOLD).astype(np.uint8)

    # Border-seeded flood fill keeps interior white/cream regions opaque
    _, labels = cv2.connectedComponents(bg_cand, connectivity=4)
    border_labels = set()
    border_labels.update(np.unique(labels[0, :]).tolist())
    border_labels.update(np.unique(labels[-1, :]).tolist())
    border_labels.update(np.unique(labels[:, 0]).tolist())
    border_labels.update(np.unique(labels[:, -1]).tolist())
    border_labels.discard(0)

    ext_bg = np.isin(labels, list(border_labels))
    fg_bin = (~ext_bg).astype(np.uint8)

    # Clear enclosed cream gaps between legs/boots and under-boot cream ground ovals (lower 30% has zero cream clothing)
    H_up, W_up = fg_bin.shape
    low_y0 = int(H_up * 0.72)
    low_rgb = rgb[low_y0:, :, :]
    low_cream = (low_rgb[:, :, 0] > 195) & (low_rgb[:, :, 1] > 170) & (low_rgb[:, :, 2] > 135)
    fg_bin[low_y0:, :][low_cream] = 0
    foot_y0 = int(H_up * 0.88)
    foot_rgb = rgb[foot_y0:, :, :]
    foot_tan = (foot_rgb[:, :, 0] > 160) & (foot_rgb[:, :, 1] > 130) & (foot_rgb[:, :, 2] > 95)
    fg_bin[foot_y0:, :][foot_tan] = 0

    # Keep only main character (and lightbulb for pose_idea)
    num_cc, cc_labels, cc_stats, _ = cv2.connectedComponentsWithStats(fg_bin, connectivity=8)
    if num_cc > 1:
        areas = cc_stats[1:, cv2.CC_STAT_AREA]
        main_idx = 1 + int(np.argmax(areas))
        keep_mask = cc_labels == main_idx
        if keep_bulb:
            min_bulb_area = 120 * (UPSCALE * UPSCALE)
            for idx in range(1, num_cc):
                if idx != main_idx and cc_stats[idx, cv2.CC_STAT_AREA] >= min_bulb_area:
                    keep_mask |= cc_labels == idx
        fg_bin = keep_mask.astype(np.uint8)

    # Smooth silhouette & ink-decontaminate outer 4px rim (no cream halo on dark 3D backgrounds)
    k3 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    fg_eroded = cv2.erode(fg_bin * 255, k3, iterations=1)
    blur = cv2.GaussianBlur(fg_eroded.astype(np.float32), (3, 3), 0.8)
    new_alpha = np.clip((blur - 70.0) / 110.0, 0.0, 1.0) * 255.0
    new_alpha = np.where(new_alpha < 8.0, 0.0, new_alpha).astype(np.uint8)

    k9 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))
    inner_core = cv2.erode((new_alpha > 10).astype(np.uint8), k9) > 0
    outer_rim = (new_alpha > 0) & (~inner_core)
    brightness = rgb.mean(axis=2)
    decontam = outer_rim & ((new_alpha < 245) | (brightness > 90.0))
    arr[decontam, 0] = INK_RGB[0]
    arr[decontam, 1] = INK_RGB[1]
    arr[decontam, 2] = INK_RGB[2]
    arr[:, :, 3] = new_alpha

    # Tight crop + transparent padding
    ys, xs = np.where(new_alpha > 10)
    tx0, tx1 = int(xs.min()), int(xs.max()) + 1
    ty0, ty1 = int(ys.min()), int(ys.max()) + 1
    cropped = Image.fromarray(arr[ty0:ty1, tx0:tx1], mode="RGBA")

    out = Image.new("RGBA", (cropped.width + 2 * OUT_PAD, cropped.height + 2 * OUT_PAD), (0, 0, 0, 0))
    out.paste(cropped, (OUT_PAD, OUT_PAD), cropped)
    return out


def build_check_sheet(items: list[tuple[str, Image.Image]], dst_path: Path):
    cols = 5
    cell_w, cell_h = 260, 320
    rows = (len(items) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * cell_w, rows * cell_h), (23, 37, 59))
    draw = ImageDraw.Draw(sheet)

    for idx, (name, im) in enumerate(items):
        r, c = divmod(idx, cols)
        x0, y0 = c * cell_w, r * cell_h
        draw.rectangle([x0 + 6, y0 + 6, x0 + cell_w - 6, y0 + cell_h - 6], outline=(58, 86, 122), width=2)
        max_w, max_h = cell_w - 28, cell_h - 52
        sc = min(max_w / im.width, max_h / im.height)
        nw, nh = max(1, int(round(im.width * sc))), max(1, int(round(im.height * sc)))
        thumb = im.resize((nw, nh), Image.Resampling.LANCZOS)
        px = x0 + (cell_w - nw) // 2
        py = y0 + 14 + (max_h - nh)
        sheet.paste(thumb, (px, py), thumb)
        draw.text((x0 + 14, y0 + cell_h - 28), f"{name} ({im.width}x{im.height})", fill=(238, 245, 255))

    sheet.save(dst_path, format="PNG")


def main():
    src_img = Image.open(SRC).convert("RGB")
    rgb = np.array(src_img)

    hero_boxes = detect_panel_boxes(rgb, (18, 125, 226, 435))
    turn_boxes = detect_panel_boxes(rgb, (240, 46, 815, 198))
    pose_boxes = detect_panel_boxes(rgb, (238, 502, 815, 632))

    if len(hero_boxes) != 1 or len(turn_boxes) != 6 or len(pose_boxes) != 6:
        raise RuntimeError(
            f"Unexpected box counts: hero={len(hero_boxes)} turn={len(turn_boxes)} pose={len(pose_boxes)}"
        )

    jobs = [("hero_full", hero_boxes[0], False)]
    for name, box in zip(TURN_NAMES, turn_boxes):
        jobs.append((name, box, False))
    for name, box in zip(POSE_NAMES, pose_boxes):
        jobs.append((name, box, name == "pose_idea"))

    rendered = []
    for name, box, keep_bulb in jobs:
        out_im = extract_sprite(src_img, box, keep_bulb=keep_bulb)
        out_path = OUT_DIR / f"{name}.png"
        out_im.save(out_path, format="PNG")
        rendered.append((name, out_im))
        print(f"Saved {out_path} -> {out_im.size}")

    check_path = OUT_DIR / "sheet_check.png"
    build_check_sheet(rendered, check_path)
    print(f"Saved QA sheet -> {check_path}")


if __name__ == "__main__":
    main()
