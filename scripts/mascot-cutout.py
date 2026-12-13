#!/usr/bin/env python3
"""
Border-seeded mascot cutout tool for Qudo.
Removes uniform exterior backgrounds (white/cream/solid) while keeping enclosed
interior regions (cream owl face, white shirt, eyes, glass) 100% opaque.

Usage:
  python scripts/mascot-cutout.py <input_image> <output_png> [--threshold 30] [--pad 16] [--size 0] [--align bottom]
  python scripts/mascot-cutout.py --batch <input_dir> <output_dir> [--threshold 30] [--pad 16] [--size 0] [--align bottom]
"""
import argparse
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

SUPPORTED_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".bmp"}


def process_image(
    src_path: Path,
    dst_path: Path,
    threshold: float = 30.0,
    pad: int = 16,
    size: int = 0,
    align: str = "bottom",
) -> dict:
    img = Image.open(src_path).convert("RGBA")
    orig_w, orig_h = img.size
    arr = np.array(img, dtype=np.uint8)

    corners = [arr[0, 0, 3], arr[0, -1, 3], arr[-1, 0, 3], arr[-1, -1, 3]]
    already_transparent = all(int(a) < 10 for a in corners)

    bg_rgb = None
    if not already_transparent:
        # Sample outer 2px border strips + corners for robust exterior background color
        border_pixels = np.concatenate(
            [
                arr[:2, :, :3].reshape(-1, 3),
                arr[-2:, :, :3].reshape(-1, 3),
                arr[:, :2, :3].reshape(-1, 3),
                arr[:, -2:, :3].reshape(-1, 3),
            ],
            axis=0,
        )
        bg_rgb = np.median(border_pixels, axis=0).astype(np.float32)

        rgb = arr[:, :, :3].astype(np.float32)
        dist = np.linalg.norm(rgb - bg_rgb[None, None, :], axis=2)
        bg_candidate = (dist <= threshold).astype(np.uint8)

        num_labels, labels = cv2.connectedComponents(bg_candidate, connectivity=4)
        border_labels = set()
        border_labels.update(np.unique(labels[0, :]).tolist())
        border_labels.update(np.unique(labels[-1, :]).tolist())
        border_labels.update(np.unique(labels[:, 0]).tolist())
        border_labels.update(np.unique(labels[:, -1]).tolist())
        border_labels.discard(0)

        ext_bg = np.isin(labels, list(border_labels))
        alpha = np.where(ext_bg, 0.0, arr[:, :, 3].astype(np.float32))

        # Subtle 1px edge defringe/feathering for pixels adjacent to exterior background
        kernel = np.ones((3, 3), np.uint8)
        dilated_bg = cv2.dilate(ext_bg.astype(np.uint8), kernel, iterations=1) > 0
        edge_ring = dilated_bg & (~ext_bg)
        edge_mask = edge_ring & (dist <= threshold * 1.8)
        if np.any(edge_mask):
            ratio = np.clip((dist[edge_mask] - threshold * 0.85) / (threshold * 0.95), 0.15, 1.0)
            alpha[edge_mask] = np.minimum(alpha[edge_mask], 255.0 * ratio)
            # Mildly push edge RGB away from cream/white bg tint
            inv_a = np.clip(ratio, 0.25, 1.0)[:, None]
            defringed = (rgb[edge_mask] - (1.0 - inv_a) * bg_rgb[None, :]) / inv_a
            arr[edge_mask, :3] = np.clip(defringed, 0, 255).astype(np.uint8)

        arr[:, :, 3] = np.clip(alpha, 0, 255).astype(np.uint8)

    # Tight crop to opaque bounding box
    alpha_mask = arr[:, :, 3] > 8
    ys, xs = np.where(alpha_mask)
    if len(xs) == 0 or len(ys) == 0:
        raise ValueError(f"Cutout removed all pixels in {src_path}; try lowering --threshold")

    x0, x1 = int(xs.min()), int(xs.max()) + 1
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    cropped = Image.fromarray(arr[y0:y1, x0:x1], mode="RGBA")

    cw, ch = cropped.size
    if pad > 0:
        padded = Image.new("RGBA", (cw + 2 * pad, ch + 2 * pad), (0, 0, 0, 0))
        padded.paste(cropped, (pad, pad), cropped)
        result = padded
    else:
        result = cropped

    if size > 0:
        usable = max(1, size - 2 * pad)
        rw, rh = result.size
        scale = min(usable / rw, usable / rh)
        nw = max(1, int(round(rw * scale)))
        nh = max(1, int(round(rh * scale)))
        resized = result.resize((nw, nh), Image.Resampling.LANCZOS)
        canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        px = (size - nw) // 2
        py = (size - nh - pad) if align == "bottom" else (size - nh) // 2
        canvas.paste(resized, (px, max(0, py)), resized)
        result = canvas

    dst_path.parent.mkdir(parents=True, exist_ok=True)
    result.save(dst_path, format="PNG")

    out_arr = np.array(result, dtype=np.uint8)
    opaque_ratio = float(np.mean(out_arr[:, :, 3] > 128))
    return {
        "input": str(src_path),
        "output": str(dst_path),
        "orig_size": [orig_w, orig_h],
        "out_size": list(result.size),
        "already_transparent": already_transparent,
        "bg_rgb": [round(float(c), 1) for c in bg_rgb] if bg_rgb is not None else None,
        "opaque_ratio": round(opaque_ratio, 4),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Border-seeded transparent cutout tool for mascots.")
    parser.add_argument("src", help="Input image path (or directory with --batch)")
    parser.add_argument("dst", help="Output PNG path (or directory with --batch)")
    parser.add_argument("--batch", action="store_true", help="Process all images in src directory")
    parser.add_argument("--threshold", type=float, default=30.0, help="RGB Euclidean distance threshold (default: 30)")
    parser.add_argument("--pad", type=int, default=16, help="Transparent padding around tight crop (default: 16)")
    parser.add_argument("--size", type=int, default=0, help="Optional square output canvas size (default: 0 = tight+pad)")
    parser.add_argument("--align", choices=["bottom", "center"], default="bottom", help="Canvas alignment when --size > 0")
    args = parser.parse_args()

    src = Path(args.src)
    dst = Path(args.dst)

    if args.batch:
        if not src.is_dir():
            raise SystemExit(f"Batch input is not a directory: {src}")
        results = []
        for item in sorted(src.iterdir()):
            if item.is_file() and item.suffix.lower() in SUPPORTED_EXTS:
                out_file = dst / f"{item.stem}.png"
                results.append(process_image(item, out_file, args.threshold, args.pad, args.size, args.align))
        print(json.dumps(results, indent=2, ensure_ascii=False))
    else:
        res = process_image(src, dst, args.threshold, args.pad, args.size, args.align)
        print(json.dumps(res, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
