#!/usr/bin/env python3
"""Pack the 8-stage overhead stills and 36-frame swim animations into unified-scale WebP sprites.

Preserves the exact unified scale from docs/ANIM.md & docs/ASSETS.md:
- Source renders: 2048x2048 at 100 px / world unit, static center = (1024, 1024).
- Packed sprites: uniform 0.5x downsample (1024x1024 virtual canvas, 50 px / world unit)
  for ALL 8 stages with symmetric cropping around (512, 512) so every frame stays anchored
  at its exact center (cellSize / 2, cellSize / 2) and renders at worldSpan = cellSize / 50.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
RENDERS_DIR = ROOT / "assets" / "renders"
ANIM_DIR = RENDERS_DIR / "anim"
OUT_DIR = ROOT / "public" / "sprites"

SOURCE_SIZE = 2048
SOURCE_PPU = 100.0
SCALE = 0.5
PACKED_PPU = SOURCE_PPU * SCALE  # 50.0 px / world unit
VIRTUAL_SIZE = int(SOURCE_SIZE * SCALE)  # 1024
VIRTUAL_CENTER = VIRTUAL_SIZE // 2  # 512
FRAME_COUNT = 36
MAX_SHEET_DIM = 3840  # Keep well below mobile 4096 GPU texture limits

# Pre-baked Lanczos single-sheet 6x6 mip tiers for large stages (zero runtime CPU downsampling,
# zero >4096 GPU textures, and ~6-15x lower network & decoded RGBA memory on mobile).
PREBAKED_MIP_CELLS: dict[str, list[int]] = {
    "whale": [144, 240],
    "kun": [256, 384, 464],
    "peng": [256, 320, 592],
    "shenlong": [256, 320, 400, 592],
}

sys.path.insert(0, str(ROOT / "scripts/blender"))
from stages import STAGES as ART_STAGES

STAGES = [(i, *stage) for i, stage in enumerate(ART_STAGES, 1)]


def load_half_scale(path: Path) -> Image.Image:
    with Image.open(path) as im:
        rgba = im.convert("RGBA")
        if rgba.size != (SOURCE_SIZE, SOURCE_SIZE):
            raise ValueError(f"Expected {SOURCE_SIZE}x{SOURCE_SIZE} for {path}, got {rgba.size}")
        return rgba.resize((VIRTUAL_SIZE, VIRTUAL_SIZE), Image.Resampling.LANCZOS)


def measure_alpha_width_px(im: Image.Image, threshold: int = 128) -> int:
    alpha = im.getchannel("A")
    mask = alpha.point(lambda p: 255 if p >= threshold else 0)
    bbox = mask.getbbox()
    if not bbox:
        return 0
    return bbox[2] - bbox[0]


def symmetric_half_extent(images: list[Image.Image], pad: int = 6) -> int:
    max_dist = 0
    for im in images:
        bbox = im.getchannel("A").getbbox()
        if not bbox:
            continue
        left, top, right, bottom = bbox
        dist = max(
            VIRTUAL_CENTER - left,
            right - VIRTUAL_CENTER,
            VIRTUAL_CENTER - top,
            bottom - VIRTUAL_CENTER,
        )
        if dist > max_dist:
            max_dist = dist
    # Round up to multiple of 4 for clean GPU alignment, cap at VIRTUAL_CENTER
    half = min(VIRTUAL_CENTER, ((max_dist + pad + 3) // 4) * 4)
    return max(16, half)


def choose_grid(cell_size: int) -> tuple[int, int, int]:
    """Return (cols, rows, sheet_count) covering FRAME_COUNT=36 frames within MAX_SHEET_DIM."""
    if cell_size * 6 <= MAX_SHEET_DIM:
        return (6, 6, 1)
    if cell_size * 4 <= MAX_SHEET_DIM and cell_size * 3 <= MAX_SHEET_DIM:
        # 3 sheets of 4x3 = 12 frames each
        return (4, 3, 3)
    # 4 sheets of 3x3 = 9 frames each (for Peng & Shenlong: ~984*3 = 2952 <= 3840)
    return (3, 3, 4)


def build_stage(stage_num: int, slug: str, name: str, expected_len: float) -> dict:
    still_path = RENDERS_DIR / f"top-{stage_num:02d}-{slug}.png"
    frame_paths = [ANIM_DIR / f"{slug}-swim-{i:02d}.png" for i in range(1, FRAME_COUNT + 1)]

    still_im = load_half_scale(still_path)
    frames = [load_half_scale(p) for p in frame_paths]

    half = symmetric_half_extent([still_im, *frames])
    cell_size = half * 2
    crop_box = (
        VIRTUAL_CENTER - half,
        VIRTUAL_CENTER - half,
        VIRTUAL_CENTER + half,
        VIRTUAL_CENTER + half,
    )

    still_crop = still_im.crop(crop_box)
    measured_px = measure_alpha_width_px(still_crop)
    measured_units = measured_px / PACKED_PPU
    rel_err = abs(measured_units - expected_len) / expected_len
    if rel_err > 0.03:
        raise RuntimeError(
            f"Scale check failed for {slug}: measured {measured_units:.3f}u vs expected {expected_len:.3f}u"
        )

    still_rel = f"sprites/{slug}-still.webp"
    still_crop.save(OUT_DIR / f"{slug}-still.webp", "WEBP", quality=88, method=5)

    cols, rows, sheet_count = choose_grid(cell_size)
    frames_per_sheet = cols * rows
    assert frames_per_sheet * sheet_count == FRAME_COUNT

    sheet_rels = []
    sheet_bytes = 0
    for s_idx in range(sheet_count):
        sheet = Image.new("RGBA", (cols * cell_size, rows * cell_size), (0, 0, 0, 0))
        start = s_idx * frames_per_sheet
        for local_i in range(frames_per_sheet):
            f_crop = frames[start + local_i].crop(crop_box)
            c = local_i % cols
            r = local_i // cols
            sheet.paste(f_crop, (c * cell_size, r * cell_size))
        fname = f"{slug}-sheet-{s_idx}.webp"
        out_path = OUT_DIR / fname
        sheet.save(out_path, "WEBP", quality=85, method=5)
        sheet_bytes += out_path.stat().st_size
        sheet_rels.append(f"sprites/{fname}")

    still_bytes = (OUT_DIR / f"{slug}-still.webp").stat().st_size
    world_span = cell_size / PACKED_PPU

    # Build pre-baked Lanczos single-sheet 6x6 mip tiers (sorted ascending by cellSize)
    mips_meta = []
    mip_bytes_total = 0
    for mip_cell in sorted(PREBAKED_MIP_CELLS.get(slug, [])):
        if mip_cell >= cell_size:
            continue
        mip_cols, mip_rows = 6, 6
        assert mip_cols * mip_rows == FRAME_COUNT
        mip_sheet = Image.new("RGBA", (mip_cols * mip_cell, mip_rows * mip_cell), (0, 0, 0, 0))
        for f_idx, frame_im in enumerate(frames):
            f_crop = frame_im.crop(crop_box).resize((mip_cell, mip_cell), Image.Resampling.LANCZOS)
            c = f_idx % mip_cols
            r = f_idx // mip_cols
            mip_sheet.paste(f_crop, (c * mip_cell, r * mip_cell))
        mip_fname = f"{slug}-mip-{mip_cell}.webp"
        mip_path = OUT_DIR / mip_fname
        mip_sheet.save(mip_path, "WEBP", quality=86, method=5)
        mip_bytes_total += mip_path.stat().st_size
        mips_meta.append(
            {
                "cellSize": mip_cell,
                "cols": mip_cols,
                "rows": mip_rows,
                "framesPerSheet": FRAME_COUNT,
                "sheets": [f"sprites/{mip_fname}"],
            }
        )

    mip_summary = (
        f" mips={[m['cellSize'] for m in mips_meta]} ({mip_bytes_total/1024:.1f}KB)"
        if mips_meta
        else ""
    )
    print(
        f"[{stage_num:02d} {slug:8s}] cell={cell_size:3d}px ({world_span:5.2f}u) "
        f"measured={measured_units:5.2f}u (expected {expected_len:5.2f}u, err={rel_err*100:.2f}%) "
        f"sheets={sheet_count}x({cols}x{rows}={cols*cell_size}x{rows*cell_size}) "
        f"still={still_bytes/1024:.1f}KB sheets={sheet_bytes/1024:.1f}KB{mip_summary}"
    )

    stage_meta = {
        "stage": stage_num,
        "slug": slug,
        "name": name,
        "cellSize": cell_size,
        "worldSpan": round(world_span, 4),
        "measuredLengthUnits": round(measured_units, 3),
        "still": still_rel,
        "sheets": sheet_rels,
        "cols": cols,
        "rows": rows,
        "framesPerSheet": frames_per_sheet,
        "frameCount": FRAME_COUNT,
        "fps": 20,
    }
    if mips_meta:
        stage_meta["mips"] = mips_meta
    return stage_meta


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--if-missing", action="store_true", help="Skip if manifest already exists")
    args = parser.parse_args()

    manifest_path = OUT_DIR / "manifest.json"
    if args.if_missing and manifest_path.exists():
        print(f"[build_sprites] Manifest already exists at {manifest_path}, skipping.")
        return 0

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    # Remove any stale WebP assets from removed/renamed stages (e.g. old jiaolong)
    active_slugs = {slug for _, slug, _, _ in STAGES}
    for old_webp in sorted(OUT_DIR.glob("*.webp")):
        stem = old_webp.stem
        slug_prefix = stem.split("-", 1)[0]
        if slug_prefix not in active_slugs:
            old_webp.unlink()
            print(f"[build_sprites] Removed stale sprite: {old_webp.name}")

    stages_meta = {}
    total_bytes = 0
    for stage_num, slug, name, expected_len in STAGES:
        meta = build_stage(stage_num, slug, name, expected_len)
        stages_meta[slug] = meta

    manifest = {
        "ppu": PACKED_PPU,
        "sourcePpu": SOURCE_PPU,
        "scale": SCALE,
        "frameCount": FRAME_COUNT,
        "fps": 20,
        "stages": stages_meta,
    }
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    for p in OUT_DIR.glob("*.webp"):
        total_bytes += p.stat().st_size
    print(f"[build_sprites] Done! Total packed sprite size: {total_bytes / (1024 * 1024):.2f} MB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
