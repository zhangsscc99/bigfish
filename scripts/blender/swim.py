"""Render a periodic sequence directly from the model definitions, with a locked camera."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from math import tau

import bpy
import numpy as np
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import build as model
from top import configure_camera

OUT = model.OUT / 'anim'
COUNT, FPS = 36, 20
SWIMMERS = ('jiaolong', 'shark', 'whale', 'kun')


def create(slug, phase=0):
    model.current = slug
    model.col = bpy.data.collections.new(slug)
    model.scene.collection.children.link(model.col)
    model.root = bpy.data.objects.new(slug, None)
    model.col.objects.link(model.root)
    if slug == 'jiaolong':
        model.jiaolong(phase)
    else:
        getattr(model, slug)()
    model.group_details(slug)
    bpy.context.view_layer.update()


def clear_pose():
    meshes = [o.data for o in model.col.objects if o.type == 'MESH']
    bpy.data.batch_remove([*model.col.objects, *meshes, model.col])


def lock_camera():
    # Identical framing to top.py, expressed in the unscaled model's units.
    points = [obj.matrix_world @ v.co for obj in model.root.children for v in obj.data.vertices]
    low = Vector([min(axis) for axis in zip(*points)])
    high = Vector([max(axis) for axis in zip(*points)])
    model.cam.location = (low + high) / 2 + Vector((0, 0, 68))
    model.cam.data.ortho_scale = max(high.x - low.x, high.y - low.y) * 1.11


def rest_meshes():
    # Bake local transforms once. Apply a single deformation field across
    # adjoining parts, including the markings on the flippers and back.
    for obj in model.root.children:
        obj.data.transform(obj.matrix_local)
        obj.matrix_basis.identity()
        coords = np.empty(len(obj.data.vertices) * 3, dtype=np.float32)
        obj.data.vertices.foreach_get('co', coords)
        yield obj.data, coords.reshape(-1, 3).T


def pose_fish(meshes, slug, phase):
    for mesh, (x, y, z) in meshes:
        distance = np.clip((8 - x) / 8, 0, 1)
        wave = phase + .56 * x
        wing = np.maximum(0, np.abs(y) - 1.55) * np.clip((x - 1.2) / 1.6, 0, 1)
        stroke = wing * np.sin(phase + .6 * x - .26 * np.abs(y))
        # Lateral beats for the shark, pitching flukes for the whale and
        # a travelling upstroke across the great fins of Kun.
        sway, lift, flap = {'shark': (1.24, .13, .09), 'whale': (.54, 1.05, .21),
                            'kun': (.78, .68, .36)}[slug]
        dy = (.068 + sway * distance**2) * np.sin(wave)
        dz = lift * distance**2 * np.cos(wave) + flap * stroke
        dx = -.13 * distance**2 * np.cos(phase) * y + flap * .56 * stroke
        yy = y + dy + .105 * np.sign(y) * stroke
        points = np.column_stack((x + dx, yy, z + dz)).astype(np.float32)
        mesh.vertices.foreach_set('co', points.ravel())
        mesh.update()


def sequence(slug):
    create(slug)
    lock_camera()
    if slug != 'jiaolong':
        meshes = list(rest_meshes())
    with tempfile.TemporaryDirectory() as folder:
        check = Path(folder) / 'wrap.png'
        for i in range(COUNT + 1):
            phase = tau * i / COUNT
            if slug == 'jiaolong':
                if i:
                    clear_pose()
                    create(slug, phase)
            else:
                pose_fish(meshes, slug, phase)
            path = OUT / f'{slug}-swim-{i+1:02d}.png' if i < COUNT else check
            model.scene.render.filepath = str(path)
            bpy.ops.render.render(write_still=True)
        clear_pose()
        subprocess.run([os.getenv('FISH_PYTHON', '/usr/bin/python3'),
                        str(Path(__file__).with_name('swim_sheet.py')), slug,
                        str(COUNT), str(FPS), str(check)], check=True)


if __name__ == '__main__':
    selected = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else SWIMMERS
    OUT.mkdir(parents=True, exist_ok=True)
    model.setup()
    configure_camera()
    model.scene.render.resolution_x = model.scene.render.resolution_y = 1024
    model.scene.cycles.samples = 12
    for slug in selected:
        if slug not in SWIMMERS:
            raise ValueError(slug)
        sequence(slug)
