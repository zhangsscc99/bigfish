#!/usr/bin/env python3
"""
Extract the Blender dragon-ascension portrait film into a web-native WebP frame
sequence + manifest for zero-<video> Canvas 2D playback.

Source:  assets/fx/dragon-ascension/dragon-ascension-portrait.mp4 (1080x1920, 24fps, 132 frames, 5.50s)
Output:  public/fx/dragon-ascension/frames/frame-000.webp .. frame-126.webp (720x1280, q=78, method=6)
         public/fx/dragon-ascension/manifest.json

Frames F126..F131 are visually identical static hold frames (MAD < 0.02/255), so
only 127 unique frames (0..126) are stored while playback spans the full 132-frame
(5.50s @ 24fps) timeline by holding F126 across F126..F131.
"""

from __future__ import annotations

import argparse
import glob
import json
import os
import shutil
import statistics
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageChops, ImageStat

ROOT = Path(__file__).resolve().parent.parent
SRC_MP4 = ROOT / "assets" / "fx" / "dragon-ascension" / "dragon-ascension-portrait.mp4"
OUT_DIR = ROOT / "public" / "fx" / "dragon-ascension"
FRAMES_DIR = OUT_DIR / "frames"
MANIFEST_PATH = OUT_DIR / "manifest.json"

TARGET_WIDTH = 720
TARGET_HEIGHT = 1280
FPS = 24
TOTAL_FRAMES = 132
UNIQUE_FRAMES = 127  # F000..F126; F126..F131 are static hold (MAD < 0.02/255)
MERGE_START_FRAME = 108  # 4.50s: dragon locks still, dark bottom settles
WEBP_QUALITY = 78
WEBP_METHOD = 6


def build_frames(force: bool = False) -> None:
    if not force and MANIFEST_PATH.exists():
        try:
            meta = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
            if (
                meta.get("uniqueFrames") == UNIQUE_FRAMES
                and meta.get("width") == TARGET_WIDTH
                and meta.get("height") == TARGET_HEIGHT
                and (FRAMES_DIR / f"frame-{UNIQUE_FRAMES - 1:03d}.webp").exists()
            ):
                print(f"[ceremony-frames] Up to date ({UNIQUE_FRAMES} frames at {TARGET_WIDTH}x{TARGET_HEIGHT}).")
                return
        except Exception:
            pass

    if not SRC_MP4.exists():
        raise FileNotFoundError(f"Source MP4 not found: {SRC_MP4}")

    FRAMES_DIR.mkdir(parents=True, exist_ok=True)
    # Clean stale frames
    for stale in FRAMES_DIR.glob("frame-*.webp"):
        stale.unlink()

    with tempfile.TemporaryDirectory(prefix="bigfish-ceremony-") as td:
        raw_dir = Path(td) / "raw"
        raw_dir.mkdir(parents=True, exist_ok=True)
        cmd = [
            "ffmpeg",
            "-v",
            "error",
            "-i",
            str(SRC_MP4),
            "-vf",
            f"scale={TARGET_WIDTH}:{TARGET_HEIGHT}:flags=lanczos",
            "-start_number",
            "0",
            str(raw_dir / "raw-%03d.png"),
        ]
        subprocess.run(cmd, check=True)
        raw_pngs = sorted(raw_dir.glob("raw-*.png"))
        if len(raw_pngs) < TOTAL_FRAMES:
            raise RuntimeError(f"Expected {TOTAL_FRAMES} decoded frames, got {len(raw_pngs)}")

        # Sanity-check static tail
        ref_last = Image.open(raw_pngs[TOTAL_FRAMES - 1]).convert("RGB")
        tail_mads = []
        for idx in range(UNIQUE_FRAMES - 1, TOTAL_FRAMES):
            im = Image.open(raw_pngs[idx]).convert("RGB")
            diff = ImageChops.difference(ref_last, im)
            mad = sum(ImageStat.Stat(diff).mean) / 3.0
            tail_mads.append(mad)
        max_tail_mad = max(tail_mads)
        if max_tail_mad > 0.5:
            raise RuntimeError(f"Tail frames F{UNIQUE_FRAMES - 1}..F{TOTAL_FRAMES - 1} diverged: max MAD={max_tail_mad:.3f}")

        sizes: list[int] = []
        for idx in range(UNIQUE_FRAMES):
            im = Image.open(raw_pngs[idx]).convert("RGB")
            out_path = FRAMES_DIR / f"frame-{idx:03d}.webp"
            im.save(out_path, "WEBP", quality=WEBP_QUALITY, method=WEBP_METHOD)
            sizes.append(out_path.stat().st_size)

    total_bytes = sum(sizes)
    avg_bytes = round(statistics.mean(sizes))
    min_bytes = min(sizes)
    max_bytes = max(sizes)

    manifest = {
        "version": 1,
        "format": "webp",
        "width": TARGET_WIDTH,
        "height": TARGET_HEIGHT,
        "fps": FPS,
        "totalFrames": TOTAL_FRAMES,
        "uniqueFrames": UNIQUE_FRAMES,
        "durationSec": round(TOTAL_FRAMES / FPS, 4),
        "mergeStartFrame": MERGE_START_FRAME,
        "mergeStartSec": round(MERGE_START_FRAME / FPS, 4),
        "quality": WEBP_QUALITY,
        "framePathPrefix": "frames/frame-",
        "framePathSuffix": ".webp",
        "padDigits": 3,
        "totalBytes": total_bytes,
        "avgFrameBytes": avg_bytes,
        "minFrameBytes": min_bytes,
        "maxFrameBytes": max_bytes,
        "rgbaPerFrameBytes": TARGET_WIDTH * TARGET_HEIGHT * 4,
    }
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    print(
        f"[ceremony-frames] Generated {UNIQUE_FRAMES} WebP frames ({TARGET_WIDTH}x{TARGET_HEIGHT}, q={WEBP_QUALITY}, method={WEBP_METHOD})\n"
        f"  Total: {total_bytes:,} bytes ({total_bytes / 1024 / 1024:.2f} MB) | "
        f"Avg: {avg_bytes / 1024:.1f} KB | Min: {min_bytes / 1024:.1f} KB | Max: {max_bytes / 1024:.1f} KB\n"
        f"  Static tail F{UNIQUE_FRAMES - 1}..F{TOTAL_FRAMES - 1} max MAD: {max_tail_mad:.4f}/255\n"
        f"  Manifest: {MANIFEST_PATH}"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Build WebP frame sequence for dragon ascension ceremony.")
    parser.add_argument("--if-missing", action="store_true", help="Skip rebuild if frames and manifest already exist.")
    args = parser.parse_args()
    build_frames(force=not args.if_missing)


if __name__ == "__main__":
    main()
