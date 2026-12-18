"""Procedural sky, ocean, gold leaf and optical passes. Input is Cycles RGBA."""

import argparse
import subprocess
from math import cos, exp, pi, sin, tau
from pathlib import Path

import cv2 as cv
import numpy as np
from PIL import Image, ImageDraw, ImageFont

cv.setNumThreads(2)
ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "assets/fx/dragon-ascension"
FPS, LENGTH = 24, 132
KEYS = [12, 44, 70, 96, 131]
CONTACT = [0, 12, 23, 29, 34, 39, 44, 51, 59, 65, 70, 77, 86, 96, 111, 131]
GOLD = np.array([1.0, 0.61, 0.205], "f")
IVORY = np.array([1.0, 0.84, 0.51], "f")


def clip(x):
    return np.clip(x, 0.0, 1.0)


def ease(x):
    u = clip(x)
    return u * u * (3 - 2 * u)


def mix(a, b, x):
    return a + (b - a) * x


def rgb(x):
    return np.asarray(x, "f")[..., None]


def blur(im, s):
    return cv.GaussianBlur(im, (0, 0), s)


def turbulence():
    rng = np.random.default_rng(76)
    tex = np.zeros((2048, 2048), "f")
    for i in range(9):
        n = 8 * 2**i
        vals = rng.standard_normal((n, n), dtype="f")
        tex += cv.resize(vals, tex.shape, interpolation=cv.INTER_CUBIC) * (0.59**i)
    return tex


TEX = turbulence()


def noise(x, y):
    u, v = np.broadcast_arrays(x, y)
    return cv.remap(
        TEX,
        np.asarray(899 + 256 * u, "f"),
        np.asarray(735 + 256 * v, "f"),
        cv.INTER_LINEAR,
        borderMode=cv.BORDER_REFLECT_101,
    )


def mountains(x, y, t, day, haze, sea):
    # Jagged silhouettes. Nearer strata drift faster and have deeper blacks.
    for j in range(3):
        z = (x + 0.015 * j * t) / (1 + 0.12 * j + 0.019 * t)
        grit = noise(15 * z, 1.3 * j + 0.5 * y)
        spires = noise(z * 6, j + 0.08)
        edge = sea - 0.08 + 0.082 * j - 0.29 * np.abs(z) ** 0.78 + 0.047 * spires + 0.008 * grit
        d = y - edge
        h = ease((d + 0.002) * 350)
        slope = noise(z * 67 + 0.6 * y, j + 2 * y)
        rim = clip(0.32 * slope + 0.23 * grit + 0.3) * np.exp(-15 * np.maximum(d, 0))
        mist = ease(3.7 * (d + 0.019 * noise(x * 4, y * 23 + t * 0.14)))
        tint = mix(np.array([0.037, 0.083, 0.14], "f"), np.array([0.115, 0.067, 0.082], "f"), day)
        ink = tint * (1.3 - 0.51 * j) + haze * (rgb(0.43 * mist + 0.31 * rim) + 0.33 - 0.138 * j)
        yield ink, rgb(h)


def sky(x, y, f, scale, wide):
    t = f / FPS
    dawn = ease((f - 14) / 37)
    reveal = ease((f - 34) / 38)
    pull = ease((f - 63) / 38)
    sea = 0.315 + 0.067 * t + 0.125 * reveal
    cy = -0.19 + 0.12 * ease(f / 38) - 0.053 * pull
    above = ease((f - 33) / 16)
    if wide:
        cy += above * (0.055 - 0.035 * pull)
    else:
        cy -= above * (0.043 + 0.032 * pull)
    dy = y - cy
    radius = 0.134 + 0.12 * ease(f / 31) + 0.24 * reveal - 0.15 * pull
    if not wide:
        radius -= 0.047 * pull
    r = np.sqrt(x * x + dy * dy)
    angle = np.arctan2(dy, x)
    # As the flash clears, look down into the rotating cloud deck. Hold the
    # centre of the disc steady while the outer banks slide underneath.
    original = x, y
    if above:
        swirl = above * (0.44 * r - 0.16 * (t - 1.5))
        cs, sn = np.cos(swirl), np.sin(swirl)
        x, y = x * cs - dy * sn + 0.21 * above * (t - 1.5), cy + x * sn + dy * cs
    warp = noise(2 * x + t * 0.063, 2 * y - t * 0.049)
    field = noise(x * 3 + 0.105 * warp, y * 4 + 0.15 * warp - 0.14 * t)
    # Backlit clouds carved out of the sky around an opening in the cloud deck.
    cloud = noise(x * 4 + 0.19 * field + t * 0.073, y * 5 + 0.15 * warp - t * 0.23)
    wisps = noise(x * 6 + 0.08 * cloud, y * 12 + 0.15 * field - t * 0.29)
    relief = 0.69 * field + 0.42 * cloud + 0.16 * wisps
    density = (r - radius) * 3.9 + 0.53 * relief - 0.66 + 0.31 * np.cos(3 * angle + 0.24 * t)
    shadow = clip(density * 0.58 + 0.54)
    sunlit = np.exp(-np.abs(r - radius) * 4)
    edge = np.exp(-np.abs(density + 0.74) * 4)
    blue = np.array([0.012, 0.039, 0.101], "f")
    umber = np.array([0.093, 0.024, 0.047], "f")
    dark = mix(blue, umber, dawn)
    light = mix(np.array([0.21, 0.52, 0.71], "f"), np.array([1.0, 0.687, 0.364], "f"), dawn)
    rays = (0.5 + 0.5 * np.sin(29 * angle + t + 2 * np.sin(13 * angle))) ** 6
    rays += 0.42 * (0.5 + 0.5 * np.sin(79 * angle - 0.8 * t + np.cos(38 * angle))) ** 8
    air = clip(1.21 - 0.92 * r - 0.064 * relief)
    haze = light * rgb(air * 0.69 + 0.42 * sunlit)
    base = dark + haze * rgb(0.19 + (0.96 - 0.87 * shadow) + 0.08 * wisps + 0.145 * rays)
    base += rgb(edge * sunlit) * IVORY * (0.17 + 0.38 * dawn)
    # Vermilion solar disc under gold leaf. Keep the brush texture inside.
    red = np.array([0.79, 0.128, 0.044], "f")
    disc = (
        mix(blue * 0.71, red, dawn) + rgb(0.053 * field + 0.026 * wisps + 0.115 * dy + 0.15 * sunlit) * GOLD
    )
    base = mix(base, disc, rgb(ease((radius - r) * scale)))
    base += rgb(np.exp(-abs(r - radius) * scale * 0.48)) * IVORY * 0.95
    base += rgb(np.exp(-abs(r - radius) * 54)) * GOLD * (0.14 + 0.33 * dawn)
    # Slender cloud crossings with bright upper edges.
    bank = noise(x * 2.8 + 0.065 * field + t * 0.24, y * 16 + 0.24 * field - t * 0.32) + 0.24 * wisps
    b = bank - 1.44 + 0.6 * ease((dy - 0.1) * 6)
    base = mix(base, haze + dark + rgb(0.27 * np.exp(-abs(b) * 3)) * IVORY, rgb(ease(b * 1.1)) * 0.52)
    if above == 1:
        return base, cy, radius
    x, y = original
    for layer, alpha in mountains(x, y, t, dawn, haze, sea):
        base = mix(base, layer, alpha * (1 - above))
    if sea < y.max():
        z = np.maximum(y - sea, 0)
        drift = 0.6 * t
        wave = noise(9 * x, z * 67 - drift) + 0.63 * noise(x * 27, z * 167 - drift * 2.2)
        ripple = np.exp(-abs(x + 0.035 * wave) * 9 / (1 + z))
        gleam = ease((wave - 0.49) * 0.86) * ripple * np.exp(-3 * z)
        water = dark + rgb(0.39 * np.exp(-z * 8) + 0.035 * wave + 0.23 * ripple) * light
        water += rgb(gleam) * (light + 0.52 * IVORY)
        base = mix(base, water, rgb(ease(z * scale) * (1 - above)))
    return base, cy, radius


def etching(shape, scale, cy, radius, f):
    # Counter-rotating rings, ticks, lance tips and open jewels.
    h, w = shape
    mask = np.zeros((h, w), np.uint8)
    center = w // 2, round(h / 2 + cy * scale)

    def at(a, d):
        return round(center[0] + d * scale * cos(a)), round(center[1] + d * scale * sin(a))

    def stroke(pts, val, thick=1):
        cv.polylines(mask, [np.int32(pts)], False, val, thick, cv.LINE_AA)

    for k, v in [(0.012, 240), (0.044, 120), (0.056, 225), (0.139, 100)]:
        cv.circle(mask, center, round((radius + k) * scale), v, 1, cv.LINE_AA)
    for i in range(192):
        a = i * tau / 192 + 0.007 * f
        d = radius + 0.024
        stroke([at(a, d), at(a, d + (0.017 if i % 4 == 0 else 0.008))], 190)
    for i in range(16):
        a = i * tau / 16 - 0.004 * f
        d = radius + 0.056
        for s in (-1, 1):
            stroke(
                [
                    at(a, d + 0.098),
                    at(a + s * 0.018, d + 0.054),
                    at(a + s * 0.049, d + 0.021),
                    at(a + s * 0.122, d),
                    at(a + s * 0.032, d + 0.014),
                    at(a, d + 0.047),
                ],
                230,
            )
            stroke([at(a, d + 0.059), at(a + s * 0.032, d + 0.082), at(a, d + 0.119)], 200)
        stroke([at(a, d + 0.1), at(a, d + (0.19 if i % 4 == 0 else 0.135))], 215)
        cv.circle(mask, at(a, d + 0.081), max(1, round(scale * 0.004)), 250, -1, cv.LINE_AA)
        for j in range(7):
            cv.circle(
                mask,
                at(a + (j + 1) * pi / 64, d + 0.063),
                max(1, round(scale * 0.0016)),
                174,
                -1,
                cv.LINE_AA,
            )
    return mask.astype("f") / 255


def astral(shape, scale, cy, f):
    # Streaks orbit the optical axis. Depth determines occlusion and trail length.
    h, w = shape
    back = np.zeros(shape, np.uint8)
    front = np.zeros_like(back)

    def screen(x, y):
        return round(w / 2 + scale * x), round(h / 2 + scale * y)

    rng = np.random.default_rng(826)
    charge = ease(f / 29)
    burst = exp(-(((f - 34) / 12) ** 2))
    for i in range(1120):
        a, r, v, b, depth, seed = rng.random(6)
        theta = a * tau + (v + 0.32) * (0.03 * f + charge * 2.6)
        speed = (0.5 + v) * (0.0025 * f + 0.47 * charge + 0.43 * ease((f - 32) / 19))
        y = (2.35 * b - speed) % 2.35 - 1.175
        dist = (0.17 + 1.22 * r * r) * (1 - 0.67 * exp(-(((f - 29) / 9) ** 2)))
        x = dist * cos(theta)
        dx = -0.025 * dist * sin(theta) * (0.25 + burst * 2)
        dy = -0.008 * (v + 0.3 + burst * 7)
        bright = (0.56 + 0.44 * sin(11 * seed + 0.13 * f + v * f * 0.08)) * (0.3 + 0.7 * v)
        width = int(scale * (0.0006 + 0.0024 * depth**6 + 0.002 * burst)) + 1
        on_top = depth > 0.83 or sin(theta) > 0.2
        plate = front if on_top else back
        if on_top and abs(x) < 0.34 and abs(y) < 0.35:
            bright *= 0.24
        if i < 48:
            width = max(1, round(width * 2.15))
            bright *= 0.86
        cv.line(
            plate,
            screen(x, y),
            screen(x + dx * depth, y + dy * depth),
            int(255 * bright),
            width,
            cv.LINE_AA,
        )
    # Twin filaments spiral up the column and unspool into the foreground.
    for j in range(6):
        prev = None
        for i in range(202):
            u = i / 201
            a = u * tau * 1.34 + 0.157 * f + pi * (j // 3) + 0.042 * (j % 3)
            radial = (0.095 + 0.48 * u + 0.016 * sin(u * 21 + j)) * (
                1 - 0.74 * burst + 0.85 * ease((f - 33) / 19)
            )
            x = radial * cos(a)
            y = cy - 0.38 + 0.99 * u + 0.085 * sin(a) + 0.008 * j
            p = screen(x, y)
            if prev is not None:
                intensity = sin(u * pi) ** 0.8 * (1 if j % 3 == 0 else 0.42)
                cv.line(
                    front if sin(a) > 0 else back,
                    prev,
                    p,
                    round(248 * intensity * (1 - ease((f - 36) / 22))),
                    max(1, round(intensity * 0.003 * scale)),
                    cv.LINE_AA,
                )
            prev = p
    # Two swept arcs skim the cloud ring, crossing behind the whiskers.
    if f > 40:
        spread = ease((f - 40) / 21)
        for j in range(2):
            for strand in range(3):
                prev = None
                for i in range(181):
                    u = i / 180
                    a = 0.065 * f + j * pi - 2.7 * u + 0.023 * strand
                    r = spread * (0.39 + 0.26 * u + 0.009 * strand)
                    p = screen(r * cos(a), cy + 0.69 * r * sin(a) + 0.035 * cos(3 * a))
                    if prev:
                        value = (1 - u) ** 0.7 * spread * (1 if strand == 0 else 0.48)
                        cv.line(back, prev, p, round(193 * value), 1, cv.LINE_AA)
                    prev = p
    # Gold shrapnel thrown radially on the morph and the roar.
    for start in (31, 66):
        for i in range(330):
            a, r, v, delay = rng.random(4)
            age = (f - start - delay * 9) / 27
            if not 0 < age < 1:
                continue
            angle = tau * a + 0.25 * age
            d = 0.055 + 0.17 * r + age * (1.8 - age) * (0.54 + v)
            length = 0.004 + 0.086 * (1 - age) ** 3 * v
            vec = cos(angle), sin(angle)
            cv.line(
                front,
                screen(vec[0] * d, cy + d * vec[1]),
                screen(vec[0] * (d + length), cy + (d + length) * vec[1]),
                int(255 * (1 - age**2)),
                max(1, round(scale * v * 0.003)),
                cv.LINE_AA,
            )
    return back.astype("f") / 255, front.astype("f") / 255


def radiance(mask, scale):
    # Scatter on a lower-resolution pyramid, retaining a crisp hot core.
    h, w = mask.shape
    lo = cv.resize(mask, (w // 4, h // 4), interpolation=cv.INTER_AREA)
    glow = 1.6 * blur(lo, max(0.72, scale * 0.0014)) + 1.8 * blur(lo, scale * 0.005)
    return cv.resize(glow, (w, h))


def composite(base, hero, alpha, x, y, scale, cy, radius, f):
    shape = base.shape[:2]
    ring = etching(shape, scale, cy, radius, f)
    back, front = astral(shape, scale, cy, f)
    radial = np.hypot(x, y - cy)
    surge = exp(-(((f - 33.5) / 5.1) ** 2))
    beam = ease((f - 12) / 16) * (1 - ease((f - 34) / 20))
    flare = exp(-(((f - 33.5) / 2.55) ** 2))
    roar = exp(-(((f - 68) / 5.8) ** 2))
    # Anamorphic star flare with a bright narrow spine.
    column = np.exp(-abs(x) * 23 / (0.2 + surge * 3)) * beam
    streak = np.exp(-abs(y - cy) * 175) * np.exp(-abs(x) * 2.3)
    core = np.exp(-abs(x) * 346) * beam + streak * (0.13 + beam + 0.36 * roar)
    base *= 1 - rgb(0.18 * ease((radial - radius) * 18))
    base += rgb(ring) * IVORY * (0.59 + 0.14 * beam)
    base += rgb(back * 1.7 + core) * IVORY + rgb(column) * GOLD
    # Grade and rim the Cycles plate using the transparent boundary.
    a = np.ascontiguousarray(alpha[:, :, 0])
    light_wrap = blur(a, max(0.7, scale * 0.0035))
    rim = np.maximum(0, a - light_wrap)
    halo = np.maximum(0, light_wrap - a)
    early = 1 - ease((f - 12) / 20)
    shadow = 0.55 * early + 0.76 * exp(-(((f - 37) / 7) ** 2))
    hero = (hero - 0.23) * 1.105 + 0.23
    hero *= np.array([1.02, 0.973, 0.905], "f")
    hero = hero * (1 - shadow) + np.array([0.02, 0.064, 0.153], "f") * shadow
    if f >= 34:
        # Separate the small gold talons and mane from the sunlit cloud tops.
        soft = cv.resize(a, None, fx=0.25, fy=0.25, interpolation=cv.INTER_AREA)
        spread = cv.dilate(soft, np.ones((5, 5), np.uint8))
        shade = cv.resize(blur(spread, scale * 0.004), shape[::-1])
        base *= 1 - rgb(0.76 * shade * ease((f - 35) / 9))
    sweep = np.exp(-(((x + 0.32 * (y - cy) - 0.92 + 0.062 * (f - 74)) / 0.074) ** 2))
    hero += rgb(sweep * 0.4 + roar * 0.034) * GOLD
    hero += rgb(rim) * IVORY * (1.22 + early + surge * 4)
    base = mix(base, hero, alpha)
    base += rgb(halo) * IVORY * 0.68
    for start in (31, 67):
        age = (f - start) / 14
        if 0 < age < 1:
            wave = np.abs(radial - 0.074 - 1.08 * age**0.72)
            base += (
                rgb(
                    (np.exp(-wave * 216) * 0.77 + np.exp(-wave * 30) * 0.42)
                    * (1 - age)
                    * (0.36 + 0.64 * (1 - a))
                )
                * IVORY
            )
    scatter = radiance(front + back * (1 - a) + 0.32 * ring * (1 - a) + rim * 0.4, scale)
    protect = 1 - 0.86 * a * ease((f - 37) / 8)
    base += rgb(front * 1.48 * protect) * IVORY + rgb(scatter * protect) * GOLD
    base += rgb(column * 0.57 + core * 0.28) * IVORY
    base += rgb(np.exp(-radial * 2.9)) * (GOLD * (surge * 1.5 + roar * 0.065))
    base += flare * np.array([0.70, 0.52, 0.32], "f")
    hot = np.maximum(0, base[:, :, 0] * 0.49 + base[:, :, 1] * 0.51 - 0.78)
    glow = cv.resize(blur(cv.resize(hot, None, fx=0.125, fy=0.125), scale * 0.004), (shape[1], shape[0]))
    base += rgb(glow) * np.array([0.39, 0.245, 0.151], "f")
    # Soft shoulder on highlights. Settle to a legible, cool shadow at the foot.
    base = np.minimum(base, 0.83) + 0.17 * (1 - np.exp(-np.maximum(0, base - 0.83) / 0.17))
    vignette = clip((x / (shape[1] / scale)) ** 2 + (y / (shape[0] / scale)) ** 2)
    base *= 1 - rgb(vignette) * 0.93
    shade = ease((f - 108) / 10)
    base *= 1 - rgb(0.2 + 0.66 * ease((y + 0.08) / 0.51)) * shade * (1 - 0.61 * alpha)
    return base


def framing(t, w, h, scale, wide):
    if t < 34:
        return w / 2, h / 2, 2.4 * scale
    # Advance out of the column, accelerate into the roar, glide to rest.
    rise = ease((t - 33) / 19)
    strike = ease((t - 48) / 20)
    settle = ease((t - 68) / 28)
    hold = ease((t - 88) / 20)
    dx = -0.065 * rise + 0.075 * strike - 0.01 * settle
    if wide:
        width = 0.31 + 0.38 * rise + 0.18 * strike - 0.15 * settle + 0.055 * hold
        dy = 0.055 - 0.12 * rise + 0.048 * strike - 0.03 * settle - 0.044 * hold
    else:
        width = 0.46 + 0.40 * rise + 0.115 * strike - 0.085 * settle + 0.06 * hold
        dy = 0.065 - 0.245 * rise + 0.092 * strike - 0.13 * settle + 0.035 * hold
    return w * (0.5 + dx), h / 2 + dy * scale, w * width


def frame(file, wide, small):
    f = int(file.stem)
    # Last six frames are held, including the atmosphere.
    t = min(f, 126)
    if t > 110:
        t -= (t - 110) ** 2 / 32
    scale = (840 + 240 * ease((t - 33) / 24) if wide else 1080) / (3 if small else 1)
    w, h = (1920, 1080) if wide else (1080, 1920)
    if small:
        w, h = w // 3, h // 3
    x = (np.arange(w, dtype="f")[None, :] - w / 2) / scale
    y = (np.arange(h, dtype="f")[:, None] - h / 2) / scale
    base, cy, radius = sky(x, y, t, scale, wide)
    layer = cv.imread(str(file), -1)
    if layer is None:
        raise FileNotFoundError(file)
    cx, center_y, span = framing(t, w, h, scale, wide)
    ratio = span / layer.shape[1]
    mat = np.array(
        [
            [ratio, 0, cx - ratio * layer.shape[1] / 2],
            [0, ratio, center_y - ratio * layer.shape[0] / 2],
        ],
        "f",
    )
    if t >= 34:
        # Low-pass the fine whiskers before minification in premultiplied RGBA.
        layer = layer.astype("f") / 255
        layer[:, :, :3] *= layer[:, :, 3:]
        layer = blur(layer, 0.43 / ratio)
        layer = cv.warpAffine(layer, mat, (w, h), flags=cv.INTER_LINEAR)
        layer[:, :, :3] /= np.maximum(layer[:, :, 3:], 1e-6)
    else:
        layer = cv.warpAffine(layer, mat, (w, h), flags=cv.INTER_LINEAR) / np.float32(255)
    hero = np.ascontiguousarray(layer[:, :, 2::-1])
    if not small:
        # Tame path-tracing grain without softening scale and eyelid boundaries.
        hero = cv.bilateralFilter(hero, 5, 0.058, 1.6)
    alpha = layer[:, :, 3:]
    base = composite(base, hero, alpha, x, y, scale, cy, radius, t)
    return np.uint8(clip(base) * 255 + 0.5)


def encode(folder, wide, crf):
    cut = "landscape" if wide else "portrait"
    movie = OUT / f"dragon-ascension-{cut}.mp4"
    subprocess.run(
        [
            "ffmpeg",
            "-loglevel",
            "error",
            "-y",
            "-framerate",
            str(FPS),
            "-i",
            str(folder / "%03d.png"),
            "-frames:v",
            str(LENGTH),
            "-an",
            "-vf",
            (
                "scale=out_color_matrix=bt709,format=yuv420p,"
                "setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709"
            ),
            "-c:v",
            "libx264",
            "-threads",
            "5",
            "-preset",
            "slow",
            "-crf",
            str(crf),
            "-profile:v",
            "high",
            "-level",
            "4.0",
            "-color_primaries",
            "bt709",
            "-color_trc",
            "bt709",
            "-colorspace",
            "bt709",
            "-movflags",
            "+faststart",
            str(movie),
        ],
        check=True,
    )
    print(movie, movie.stat().st_size, flush=True)
    return movie


def contact(movie):
    # Sample the actual H.264 delivery. Times reference the first frame at t=0.
    cap = cv.VideoCapture(str(movie))
    sheet = Image.new("RGB", (1160, 2208), "#110e12")
    pen = ImageDraw.Draw(sheet)
    font_path = Path("/System/Library/Fonts/Menlo.ttc")
    font = ImageFont.truetype(str(font_path), 16) if font_path.exists() else ImageFont.load_default(16)
    for i in range(LENGTH):
        ok, im = cap.read()
        if not ok:
            raise ValueError(f"Frame {i} missing")
        if i in CONTACT:
            j = CONTACT.index(i)
            x, y = 16 + j % 4 * 286, 16 + j // 4 * 546
            sheet.paste(
                Image.fromarray(cv.cvtColor(im, cv.COLOR_BGR2RGB)).resize(
                    (270, 480), Image.Resampling.LANCZOS
                ),
                (x, y),
            )
            pen.text((x, y + 491), f"{i / FPS:05.2f} s", font=font, fill="#f7cf8d")
            pen.text((x + 208, y + 491), f"F{i:03d}", font=font, fill="#bfae9e")
    cap.release()
    sheet.save(OUT / "contact-sheet.png")


def run(args):
    if args.preview:
        args.preview.mkdir(parents=True, exist_ok=True)
        for f in args.frames or CONTACT:
            name = f"{f:03d}.png"
            im = frame(args.folder / name, args.wide, True)
            Image.fromarray(im).save(args.preview / name)
        return
    cache = args.folder / ("landscape" if args.wide else "portrait")
    cache.mkdir(exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    for i in args.frames or range(LENGTH):
        name = f"{i:03d}.png"
        if args.resume and (cache / name).exists():
            continue
        print(cache.name, name, flush=True)
        im = frame(args.folder / name, args.wide, False)
        if not cv.imwrite(
            str(cache / name), cv.cvtColor(im, cv.COLOR_RGB2BGR), [cv.IMWRITE_PNG_COMPRESSION, 1]
        ):
            raise OSError(cache / name)
    if not args.frames:
        movie = encode(cache, args.wide, args.crf)
        if not args.wide:
            for i in KEYS:
                with Image.open(cache / f"{i:03d}.png") as still:
                    still.save(OUT / f"frame-{i:03d}.png")
            contact(movie)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("folder", type=Path)
    parser.add_argument("--preview", type=Path)
    parser.add_argument("--wide", action="store_true")
    parser.add_argument("--resume", action="store_true", help="Reuse already graded PNG files")
    parser.add_argument("--frames", nargs="+", type=int, help="Grade selected frames only")
    parser.add_argument("--crf", type=int)
    args = parser.parse_args()
    if args.crf is None:
        args.crf = 22 if args.wide else 23
    run(args)
