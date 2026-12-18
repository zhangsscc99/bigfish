"""Render animated creature passes inside bigfish-assets.blend. See docs/FX.md."""

import argparse
from math import pi, sin, cos
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import shenlong as dragon

source = bpy.data.filepath
from swim import flight

# swim imports build, whose scene initialization resets the current file.
bpy.ops.wm.open_mainfile(filepath=source)
from top import configure_camera

p = argparse.ArgumentParser()
p.add_argument("folder", type=Path)
p.add_argument("--preview", action="store_true")
p.add_argument("--cpu", action="store_true", help="Skip Metal initialization")
p.add_argument("--frames", type=int, nargs="+", default=range(132))
args = p.parse_args(sys.argv[sys.argv.index("--") + 1 :])
args.folder.mkdir(parents=True, exist_ok=True)

scene = bpy.context.scene
configure_camera()
cam = scene.camera
cam.data.clip_end = 150
render = scene.render
render.fps = 24
render.image_settings.compression = 15
render.resolution_x, render.resolution_y = (864, 640) if args.preview else (2592, 1920)
# Keep the canvas for both cameras, skip empty side tiles.
render.use_border = True
render.use_crop_to_border = False
render.border_min_x, render.border_max_x = 0.11, 0.89
scene.cycles.samples = 3 if args.preview else 64
scene.cycles.max_bounces = 2
scene.cycles.use_denoising = False
prefs = bpy.context.preferences.addons["cycles"].preferences
scene.cycles.device = "CPU"
if sys.platform == "darwin" and not args.cpu:
    prefs.compute_device_type = "METAL"
    prefs.refresh_devices()
    for device in prefs.devices:
        device.use = device.type == "METAL"
    scene.cycles.device = "GPU"
bpy.data.materials["Honey"].node_tree.nodes["Principled BSDF"].inputs[
    "Emission Strength"
].default_value = 1.15
scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0.27
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.view_settings.exposure = 0.13
for group in scene.collection.children:
    group.hide_render = True
bird, snake = sorted(scene.collection.children, key=lambda c: c.name)[-2:]


def ease(x):
    u = np.clip(x, 0, 1)
    return u * u * (3 - 2 * u)


def ramp(f, a, b):
    return float(ease((f - a) / (b - a)))


def prepare(group):
    root = next(o for o in group.objects if o.type == "EMPTY")
    root.location = (0, 0, 0)
    root.scale = (1,) * 3 if group == bird else (0.02,) * 3
    for obj in root.children:
        m = obj.data
        data = np.empty((len(m.vertices), 3), "f")
        if group == bird:
            m.transform(obj.matrix_local)
            obj.matrix_basis.identity()
            m.vertices.foreach_get("co", data.ravel())
            yield m, obj.name.split(".")[0], data.T, None
        else:
            rig = np.empty((len(data), 4), "f")
            m.attributes["Bind"].data.foreach_get("vector", data.ravel())
            m.color_attributes["Motion"].data.foreach_get("color", rig.ravel())
            yield m, obj["form"], data.T, rig.T


def coil(f):
    # Integrate unit tangents along the bind length. Bank the skull independently
    # from the tail and carry a travelling wave through the lower turns.
    u = np.arange(1001, dtype="f")
    turn = ramp(f, 37, 79)
    roar = ramp(f, 51, 66) - ramp(f, 66, 92)
    phase = (f - 38) * 0.086
    k = [0, 90, 185, 295, 410, 510, 630, 740, 855, 1000]
    a = np.interp(u, k, [-0.48, -0.15, 0.95, 2.08, 2.78, 2.94, 2.05, 0.68, 0.25, 0.88])
    a += 0.19 * np.sin(phase - 0.012 * u) * ease(u / 240) + 0.085 * cos(phase)
    pitch = 1.28 + 0.94 * np.sin(0.011 * u - phase) * ease(u / 160)
    a = pitch * (1 - turn) + a * turn + 0.58 * roar * (1 - ease(u / 220))
    a = np.convolve(np.pad(a, 25, "edge"), np.ones(51) / 51, "valid")
    depth = 0.22 + 0.125 * np.cos(0.012 * u - phase) + 0.08 * roar
    roll = (-1.16 + 0.15 * sin(phase) + 0.18 * roar) * (1 - ease(u / 310)) - (
        1.34 + 0.29 * np.cos(0.013 * u - phase)
    ) * ease(u / 310)
    tangent = np.array([np.cos(a) * np.cos(depth), np.sin(a) * np.cos(depth), np.sin(depth)])
    side = np.array([-np.sin(a), np.cos(a), 0 * u])
    up = np.cross(tangent.T, side.T).T
    normal = side * np.cos(roll) + up * np.sin(roll)
    dorsal = up * np.cos(roll) - side * np.sin(roll)
    center = -np.cumsum(tangent, axis=1) + tangent[:, :1]
    return np.array([center, tangent, normal, dorsal], dtype="f"), phase, roar


def pose(part, bind, motion, frame):
    axes, phase, roar = frame
    s, w, lag, fan = motion
    bx, by, bz = bind
    x, y, z = bx + s, by, bz
    # The sprite has separate overhead and lateral irises. Retain only the
    # lateral pair for this three-quarter view (24 x 13 vertices per gem).
    if part in ("Eye", "Pupil", "Fire", "Glint"):
        top = ((np.arange(len(x)) // 312) % 2 == 1) if part in ("Eye", "Pupil") else True
        y = np.where(top, 0, y * 1.025)
        z = np.where(top, 5, z)
    if part == "Socket":
        top = (np.arange(len(x)) // 312) % 2 == 0
        y = np.where(top, 0, y)
        z = np.where(top, 5, z)
    if part in dragon.HAIR:
        beat = 1.8 * phase - 4 * w - 0.29 * lag - 0.009 * s
        amp = dragon.HAIR[part] * w
        y = y + amp * np.sin(beat)
        z = z + amp * np.sin(beat + 0.7)
    elif part in dragon.LEGS:
        beat = phase - lag - 0.55 * w
        x += 18 * w * np.sin(beat) + fan * 4 * np.cos(beat)
        y = y * (0.78 + 0.1 * np.cos(beat))
        z = z + 12 * w * np.cos(beat + 0.7)
        twist = np.where(s < 400, 0.44, -0.82)
        y, z = y * np.cos(twist) - z * np.sin(twist), y * np.sin(twist) + z * np.cos(twist)
        x += np.where(s < 400, -58, 32) * w
    if part in ("Chin", "Jaw", "Tongue", "Throat", "Beard", "Fangs"):
        # The first seven tooth meshes on either side belong to the skull.
        weight = ((np.arange(len(x)) % 1242) >= 7 * 9 * 14) if part == "Fangs" else 1
        angle = (0.14 - 0.32 * roar) * weight
        x, z = (
            19 + (x - 19) * np.cos(angle) - (z + 12) * np.sin(angle),
            -12 + (x - 19) * np.sin(angle) + (z + 12) * np.cos(angle),
        )
    i = np.maximum(0, s.astype(int))
    c, t, n, d = axes[:, :, i]
    size = 1 + 0.21 * (1 - ease(s / 195))
    return (c + t * (s - i) * (-1) + (t * x + n * y + d * z) * size).T.astype("f")


def light(name, direction, color, power):
    obj = scene.objects[name]
    obj.rotation_euler = Vector(direction).to_track_quat("Z", "Y").to_euler()
    obj.data.energy = power
    obj.data.color = color


def shoot(f):
    f = min(f, 126)
    if f > 110:
        f -= (f - 110) ** 2 / 32
    peng = f < 34
    bird.hide_render, snake.hide_render = not peng, peng
    if peng:
        phase = f * 0.27 - 1.5
        span = 18.8 - 3 * ramp(f, 0, 17) + 15 * ramp(f, 18, 34)
        cam.location = (0, (4.7 + (0.17 - 0.38 * ramp(f, 0, 34)) * span), 58)
        light("Apricot", (-4, 6, 5), (1, 0.81, 0.53), 4.2)
        light("Rim", (1, 5, -2), (1, 0.48, 0.15), 6 + f * 0.28)
    else:
        axes = coil(f)
        rise = ramp(f, 34, 56)
        strike = ramp(f, 48, 66)
        settle = ramp(f, 65, 94)
        span = 690 - 160 * rise - 183 * strike + 190 * settle + 24 * ramp(f, 94, 126)
        # The focal point tracks the skull as the camera pulls back.
        hx = -0.075 * sin(rise * pi) - 0.063 * rise + 0.143 * settle
        hy = -0.19 + 0.33 * rise - 0.15 * strike + 0.292 * settle + 0.018 * sin(f * 0.106)
        cam.location = (-hx * span * 0.02, -hy * span * 0.02, 58)
        span *= 0.02
        light("Apricot", (-4 + 9 * strike, 6, 4), (1, 0.78, 0.52), 4.1 + 2 * strike)
        light("Rim", (-5, 4, -4), (1, 0.43, 0.11), 16 + 5 * cos(f * 0.14))
    light("Sky", (4, -5, 3), (1, 0.64, 0.45), 2.1)
    cam.data.ortho_scale = span * 2.4
    for m, part, raw, motion in models[peng]:
        if peng:
            x, y, z = flight(part, *raw, phase)
            bank = 0.22 * sin(0.18 * f)
            points = np.column_stack((-y * cos(bank) + z * sin(bank), x, z * cos(bank) + y * sin(bank)))
        else:
            points = pose(part, raw, motion, axes)
        m.vertices.foreach_set("co", np.ascontiguousarray(points, "f").ravel())
        m.update()


models = {True: list(prepare(bird)), False: list(prepare(snake))}
for frame in args.frames:
    shoot(frame)
    render.filepath = str(args.folder / f"{frame:03d}.png")
    bpy.ops.render.render(write_still=True)
