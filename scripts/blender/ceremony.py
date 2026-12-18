"""Render animated creature passes inside bigfish-assets.blend. See docs/FX.md."""

import argparse
import shutil
import sys
from math import cos, sin, tau
from pathlib import Path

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
# Restrict the render border to the Peng pass.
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
    if group == snake:
        # Rotate the entire swimming rig in the XY plane: snout +X -> +Y.
        root.rotation_euler = (0, 0, tau / 4)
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


def overhead_pose(part, bind, motion, phase, roar):
    # Use the sprite's XY swimming rig, including its overhead eyes and toe fans.
    # Only the mandible rotates in depth. Splay its outer edges during the roar
    # so the red throat and lower fangs read even from directly above.
    if part in ("Chin", "Jaw", "Tongue", "Throat", "Beard", "Fangs"):
        x, y, z = bind
        # Seven upper teeth per side, each with nine rings of fourteen vertices.
        lower = (np.arange(len(x)) % 1242 >= 7 * 9 * 14) if part == "Fangs" else 1
        angle = -0.32 * roar * lower
        bind = np.array(
            [
                19 + (x - 19) * np.cos(angle) - (z + 12) * np.sin(angle),
                y * (1 + 0.49 * roar * lower * ease((x - 20) / 45)),
                -12 + (x - 19) * np.sin(angle) + (z + 12) * np.cos(angle),
            ],
            "f",
        )
    return dragon.pose(part, bind, motion, phase)


def light(name, direction, color, power):
    obj = scene.objects[name]
    obj.rotation_euler = Vector(direction).to_track_quat("Z", "Y").to_euler()
    obj.data.energy = power
    obj.data.color = color


def shoot(f):
    f = min(f, 108)
    peng = f < 34
    bird.hide_render, snake.hide_render = not peng, peng
    render.use_border = peng
    if peng:
        render.resolution_x, render.resolution_y = (864, 640) if args.preview else (2592, 1920)
        phase = f * 0.27 - 1.5
        span = 18.8 - 3 * ramp(f, 0, 17) + 15 * ramp(f, 18, 34)
        cam.location = (0, (4.7 + (0.17 - 0.38 * ramp(f, 0, 34)) * span), 58)
        light("Apricot", (-4, 6, 5), (1, 0.81, 0.53), 4.2)
        light("Rim", (1, 5, -2), (1, 0.48, 0.15), 6 + f * 0.28)
        light("Sky", (4, -5, 3), (1, 0.64, 0.45), 2.1)
        cam.data.ortho_scale = span * 2.4
    else:
        render.resolution_x, render.resolution_y = (448, 700) if args.preview else (1344, 2100)
        # One travelling wave from the reveal to the sprite's rest pose.
        swim_time = f - max(0, f - 88) ** 2 / 40
        phase = tau * (swim_time - 98) / (98 - 44)
        roar = ramp(f, 51, 66) - ramp(f, 66, 92)
        # Fixed orthographic -Z. Turn the lights with the rig to keep the dorsal highlights.
        cam.location = (0, -286 * 0.02, 58)
        span = 930 * 0.02
        light("Apricot", (-8, -5 + 9 * roar, 6), (1, 0.88, 0.70), 3.65 + 0.65 * roar)
        light("Rim", (6, -2, 2.5), (1, 0.59, 0.27), 3.45 + 0.65 * cos(swim_time * 0.14))
        light("Sky", (4, 6, 4), (0.76, 0.85, 1), 1.85)
        cam.data.ortho_scale = span
    for m, part, raw, motion in models[peng]:
        if peng:
            x, y, z = flight(part, *raw, phase)
            bank = 0.22 * sin(0.18 * f)
            points = np.column_stack((-y * cos(bank) + z * sin(bank), x, z * cos(bank) + y * sin(bank)))
        else:
            points = overhead_pose(part, raw, motion, phase, roar)
        m.vertices.foreach_set("co", np.ascontiguousarray(points, "f").ravel())
        m.update()


models = {True: list(prepare(bird)), False: list(prepare(snake))}
held_plate = None
for frame in args.frames:
    path = args.folder / f"{frame:03d}.png"
    if frame >= 108 and held_plate:
        if path != held_plate:
            shutil.copyfile(held_plate, path)
        continue
    shoot(frame)
    render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    if frame >= 108:
        held_plate = path
