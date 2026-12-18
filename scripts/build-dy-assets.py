#!/usr/bin/env python3
"""Build Douyin-compliant assets into `douyin/` from the untouched web assets.

Outputs (zero .webp, zero .ogg, zero .woff2, single sheet <= 2048px):
  - douyin/assets/sprites/{tadpole,frog,goldfish}-{still,sheet-0}.png  (main package, Stage 1-3)
  - douyin/detail/assets/sprites/{shark,whale,kun,peng,shenlong}-{still,sheet-0}.png (detail subpackage, Stage 4-8)
  - douyin/assets/sprites/manifest.json
  - douyin/assets/cover/ascension.jpg (720x1280)
  - douyin/assets/cover/evolution.png (960x96)
  - douyin/detail/assets/victory/shenlong.jpg (720x1280)
  - douyin/detail/assets/fx/dragon-ascension.mp4 (540x960 H.264 24fps faststart)
  - douyin/assets/audio/{eat,evolve,victory,hurt,death}.mp3 (44.1 kHz mono 64kbps)
  - douyin/fonts/NotoSansSC-Subset.ttf (static instanced subset covering all UI & gameplay glyphs)
"""
from __future__ import annotations

import json
import math
import os
import shutil
import struct
import subprocess
import tempfile
import wave
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PUB = ROOT / "public"
DY = ROOT / "douyin"

MAIN_SPRITES = DY / "assets" / "sprites"
DETAIL_SPRITES = DY / "detail" / "assets" / "sprites"
COVER_OUT = DY / "assets" / "cover"
VICTORY_OUT = DY / "detail" / "assets" / "victory"
FX_OUT = DY / "detail" / "assets" / "fx"
AUDIO_OUT = DY / "assets" / "audio"
FONT_OUT = DY / "fonts" / "NotoSansSC-Subset.otf"
LEGACY_FONT = DY / "fonts" / "NotoSansSC-Subset.ttf"

# Stage asset selection: keep sheet <= 1536x1536 (<= 2048 mobile limit) while >=1.25x mobile DPR2 crispness
STAGE_SOURCES = [
    # (slug, in_main_pkg, sheet_src_webp, cell_size)
    ("tadpole", True, "tadpole-sheet-0.webp", 72),
    ("frog", True, "frog-sheet-0.webp", 88),
    ("goldfish", True, "goldfish-sheet-0.webp", 128),
    ("shark", False, "shark-sheet-0.webp", 232),
    ("whale", False, "whale-mip-240.webp", 240),
    ("kun", False, "kun-mip-256.webp", 256),
    ("peng", False, "peng-mip-256.webp", 256),
    ("shenlong", False, "shenlong-mip-256.webp", 256),
]


def save_quantized_png(im: Image.Image, out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    rgba = im.convert("RGBA")
    # FASTOCTREE preserves full alpha channel gradients while cutting PNG size ~3-4x
    q = rgba.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.FLOYDSTEINBERG)
    q.save(out_path, format="PNG", optimize=True)


def build_sprites() -> None:
    src_manifest = json.loads((PUB / "sprites" / "manifest.json").read_text(encoding="utf-8"))
    MAIN_SPRITES.mkdir(parents=True, exist_ok=True)
    DETAIL_SPRITES.mkdir(parents=True, exist_ok=True)

    dy_manifest = {
        "ppu": src_manifest["ppu"],
        "sourcePpu": src_manifest["sourcePpu"],
        "scale": src_manifest["scale"],
        "frameCount": src_manifest["frameCount"],
        "fps": src_manifest["fps"],
        "stages": {},
    }

    for slug, in_main, sheet_file, cell_size in STAGE_SOURCES:
        meta = src_manifest["stages"][slug]
        out_dir = MAIN_SPRITES if in_main else DETAIL_SPRITES
        rel_prefix = "assets/sprites" if in_main else "detail/assets/sprites"

        # Still image (resized to cell_size for compact RGBA & fast decode)
        still_src = PUB / "sprites" / f"{slug}-still.webp"
        still_dst = out_dir / f"{slug}-still.png"
        with Image.open(still_src) as im:
            rgba = im.convert("RGBA")
            if rgba.width != cell_size or rgba.height != cell_size:
                rgba = rgba.resize((cell_size, cell_size), Image.Resampling.LANCZOS)
            save_quantized_png(rgba, still_dst)

        # 6x6 36-frame swim sheet
        sheet_src = PUB / "sprites" / sheet_file
        sheet_dst = out_dir / f"{slug}-sheet-0.png"
        with Image.open(sheet_src) as im:
            rgba = im.convert("RGBA")
            expected = cell_size * 6
            if rgba.width != expected or rgba.height != expected:
                rgba = rgba.resize((expected, expected), Image.Resampling.LANCZOS)
            save_quantized_png(rgba, sheet_dst)

        dy_manifest["stages"][slug] = {
            "stage": meta["stage"],
            "slug": slug,
            "name": meta["name"],
            "cellSize": cell_size,
            "worldSpan": meta["worldSpan"],
            "measuredLengthUnits": meta["measuredLengthUnits"],
            "still": f"{rel_prefix}/{slug}-still.png",
            "sheets": [f"{rel_prefix}/{slug}-sheet-0.png"],
            "cols": 6,
            "rows": 6,
            "framesPerSheet": 36,
            "frameCount": 36,
            "fps": meta["fps"],
            "subpackage": not in_main,
        }
        print(
            f"[sprite] {slug:8s} cell={cell_size:3d} sheet={sheet_dst.stat().st_size // 1024:4d}KB "
            f"still={still_dst.stat().st_size // 1024:3d}KB ({'main' if in_main else 'detail'})"
        )

    manifest_path = MAIN_SPRITES / "manifest.json"
    manifest_path.write_text(json.dumps(dy_manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def build_cover_and_victory() -> None:
    COVER_OUT.mkdir(parents=True, exist_ok=True)
    VICTORY_OUT.mkdir(parents=True, exist_ok=True)

    # Cover backdrop (opaque portrait JPEG 720x1280)
    with Image.open(PUB / "cover" / "ascension.webp") as im:
        rgb = im.convert("RGB").resize((720, 1280), Image.Resampling.LANCZOS)
        out = COVER_OUT / "ascension.jpg"
        rgb.save(out, format="JPEG", quality=86, optimize=True, progressive=False)
        print(f"[cover] ascension.jpg -> {out.stat().st_size // 1024}KB")

    # Evolution chain strip (transparent PNG 960x96)
    with Image.open(PUB / "cover" / "evolution.webp") as im:
        rgba = im.convert("RGBA").resize((960, 96), Image.Resampling.LANCZOS)
        out = COVER_OUT / "evolution.png"
        save_quantized_png(rgba, out)
        print(f"[cover] evolution.png -> {out.stat().st_size // 1024}KB")

    # Victory poster (opaque portrait JPEG 720x1280)
    with Image.open(PUB / "dragon-victory" / "shenlong.webp") as im:
        rgb = im.convert("RGB").resize((720, 1280), Image.Resampling.LANCZOS)
        out = VICTORY_OUT / "shenlong.jpg"
        rgb.save(out, format="JPEG", quality=86, optimize=True, progressive=False)
        print(f"[victory] shenlong.jpg -> {out.stat().st_size // 1024}KB")


def build_ceremony_video() -> None:
    FX_OUT.mkdir(parents=True, exist_ok=True)
    src = ROOT / "assets" / "fx" / "dragon-ascension" / "dragon-ascension-portrait.mp4"
    dst = FX_OUT / "dragon-ascension.mp4"
    cmd = [
        "ffmpeg",
        "-y",
        "-i",
        str(src),
        "-vf",
        "scale=540:960:flags=lanczos",
        "-c:v",
        "libx264",
        "-profile:v",
        "main",
        "-level:v",
        "3.1",
        "-pix_fmt",
        "yuv420p",
        "-r",
        "24",
        "-crf",
        "24",
        "-preset",
        "slow",
        "-movflags",
        "+faststart",
        "-an",
        str(dst),
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    print(f"[ceremony] dragon-ascension.mp4 -> {dst.stat().st_size // 1024}KB")


def _write_wav_and_encode_mp3(samples: list[float], out_mp3: Path, sr: int = 44100) -> None:
    out_mp3.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
        wav_path = tmp.name
    try:
        with wave.open(wav_path, "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(sr)
            pcm = bytearray()
            for s in samples:
                v = max(-1.0, min(1.0, s))
                pcm.extend(struct.pack("<h", int(v * 32767)))
            wf.writeframes(pcm)
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-i",
                wav_path,
                "-ar",
                "44100",
                "-ac",
                "1",
                "-b:a",
                "64k",
                str(out_mp3),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        print(f"[audio] {out_mp3.name} -> {out_mp3.stat().st_size / 1024:.1f}KB")
    finally:
        if os.path.exists(wav_path):
            os.remove(wav_path)


def _osc_wave(kind: str, phase: float) -> float:
    p = (phase / (2.0 * math.pi)) % 1.0
    if kind == "sine":
        return math.sin(phase)
    if kind == "triangle":
        return 4.0 * abs(p - 0.5) - 1.0
    if kind == "sawtooth":
        return 2.0 * p - 1.0
    return math.sin(phase)


def _add_tone(buf: list[float], sr: int, start_s: float, dur_s: float, f0: float, f1: float, peak: float, attack_s: float, kind: str) -> None:
    n0 = int(start_s * sr)
    n_len = int(dur_s * sr)
    phase = 0.0
    for i in range(n_len):
        idx = n0 + i
        if idx >= len(buf):
            break
        t = i / sr
        frac = t / max(1e-6, dur_s)
        freq = f0 * ((f1 / f0) ** frac) if f1 != f0 else f0
        phase += 2.0 * math.pi * freq / sr
        if t < attack_s:
            env = (t / max(1e-6, attack_s)) * peak
        else:
            rem = (t - attack_s) / max(1e-6, dur_s - attack_s)
            env = peak * (0.005 ** rem)
        buf[idx] += _osc_wave(kind, phase) * env


def build_offline_audio() -> None:
    sr = 44100
    # 1. eat.mp3 (water pop)
    eat = [0.0] * int(sr * 0.14)
    _add_tone(eat, sr, 0.0, 0.11, 340.0, 560.0, 0.42, 0.012, "sine")
    _write_wav_and_encode_mp3(eat, AUDIO_OUT / "eat.mp3", sr)

    # 2. evolve.mp3 (4-note triangle arpeggio)
    evo = [0.0] * int(sr * 0.72)
    for idx, freq in enumerate([330.0, 440.0, 554.37, 659.25]):
        _add_tone(evo, sr, idx * 0.075, 0.36, freq, freq, 0.36, 0.02, "triangle")
    _write_wav_and_encode_mp3(evo, AUDIO_OUT / "evolve.mp3", sr)

    # 3. victory.mp3 (ascent + sustained G chord)
    vic = [0.0] * int(sr * 2.05)
    for idx, freq in enumerate([392.0, 493.88, 587.33, 783.99, 987.77]):
        _add_tone(vic, sr, idx * 0.075, 0.40, freq, freq, 0.30, 0.02, "triangle")
    for idx, freq in enumerate([98.0, 196.0, 293.66, 392.0, 493.88]):
        _add_tone(vic, sr, 0.36 + idx * 0.045, 1.40, freq, freq, max(0.08, 0.30 - idx * 0.04), 0.06, "sine")
    _write_wav_and_encode_mp3(vic, AUDIO_OUT / "victory.mp3", sr)

    # 4. hurt.mp3
    hurt = [0.0] * int(sr * 0.24)
    _add_tone(hurt, sr, 0.0, 0.21, 240.0, 86.0, 0.48, 0.012, "triangle")
    _write_wav_and_encode_mp3(hurt, AUDIO_OUT / "hurt.mp3", sr)

    # 5. death.mp3
    death = [0.0] * int(sr * 0.40)
    _add_tone(death, sr, 0.0, 0.35, 160.0, 48.0, 0.45, 0.02, "sawtooth")
    _write_wav_and_encode_mp3(death, AUDIO_OUT / "death.mp3", sr)


def build_font_subset() -> None:
    raw_otf = Path("/Users/wangyuting/.gemini/antigravity-cli/brain/aad46576-23df-4c2e-bfa6-82ea4de90a61/scratch/raw-fonts/NotoSansCJKsc-Medium.otf")
    py_bin = Path("/Users/wangyuting/.local/share/uv/tools/mlx-gen/bin/python3")
    if not raw_otf.exists() or not py_bin.exists():
        print("[font] Skipping subset (source OTF or fontTools python missing)")
        return

    chars = (
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"
        " +-*/=:.,!?()[]{}<>@#$%^&_|~`'\"\\·→←↑↓×【】—…，。！？（）：「」°、"
        "大鱼吞噬进化扶摇出海八阶从蝌蚪到青蛙金鱼鲨鱼鲸鱼鲲鹏神龙"
        "轻点海面立即试玩点击画布小鱼已吞最高下方进入完整深海之旅"
        "第终阶剩余生命自由遨游静音音效开闭"
        "体长可及以下生物腾海化龙达成现世纵横沧溟命余"
        "三条命耗尽止步深海被高阶生物达到阶段存活时间数量只"
        "重新开始按钮开启新一局蜕变"
        "神龙通关始于一尾今已龙腾九天用时本机云端最快新纪录再来一局继续"
        "正在加载详情失败点此重试拖动虚拟摇杆松手即停避开同阶或低阶预览接着上一局"
        "开始游戏得分连击能量光球收集返回暂停"
        "一二三四五六七八九十零百千万"
    )
    uniq_text = "".join(sorted(set(chars)))
    pyftsubset = py_bin.parent / "pyftsubset"
    subprocess.run(
        [
            str(pyftsubset),
            str(raw_otf),
            f"--text={uniq_text}",
            f"--output-file={FONT_OUT}",
            "--layout-features=*",
            "--no-hinting",
        ],
        check=True,
    )
    if LEGACY_FONT.exists():
        LEGACY_FONT.unlink()
    print(f"[font] NotoSansSC-Subset.otf ({len(uniq_text)} chars) -> {FONT_OUT.stat().st_size // 1024}KB")


def cleanup_template_detail_placeholder() -> None:
    placeholder = DY / "detail" / "assets" / "arena.json"
    if placeholder.exists():
        placeholder.unlink()
        print("[clean] removed template detail/assets/arena.json")


if __name__ == "__main__":
    cleanup_template_detail_placeholder()
    build_sprites()
    build_cover_and_victory()
    build_ceremony_video()
    build_offline_audio()
    build_font_subset()
    print("Done building Douyin assets.")
