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
from top import configure_camera, align_sprite
from stages import TOP_SIZE, TOP_SPAN, render_radius

OUT = model.OUT / 'anim'
COUNT, FPS = 36, 20
SWIMMERS = tuple(model.IDS)


def create(slug):
    model.current = slug
    model.col = bpy.data.collections.new(slug)
    model.scene.collection.children.link(model.col)
    model.root = bpy.data.objects.new(slug, None)
    model.col.objects.link(model.root)
    getattr(model, slug)()
    model.group_details(slug)
    bpy.context.view_layer.update()


def clear_pose():
    meshes = [o.data for o in model.col.objects if o.type == 'MESH']
    bpy.data.batch_remove([*model.col.objects, *meshes, model.col])


def lock_camera():
    # Match the still framing. Deformations stay in local mesh coordinates.
    points = [obj.matrix_world @ v.co for obj in model.root.children for v in obj.data.vertices]
    low = Vector([min(axis) for axis in zip(*points)])
    high = Vector([max(axis) for axis in zip(*points)])
    length = model.LENGTHS[model.IDS.index(model.current)]
    scale = length / (high.x - low.x)
    model.root.scale = (scale,) * 3
    center = align_sprite((low + high) * (scale / 2), model.current)
    model.cam.location = center + Vector((0, 0, 68))
    model.cam.data.ortho_scale = TOP_SPAN

    # Skip shading distant transparent pixels without cropping the output.
    render = model.scene.render
    radius = render_radius(model.current) / TOP_SIZE
    render.use_border = radius < .5
    render.use_crop_to_border = False
    render.border_min_x = render.border_min_y = .5 - radius
    render.border_max_x = render.border_max_y = .5 + radius
    return scale


def rest_meshes():
    # Bake local transforms once. Apply a single deformation field across
    # adjoining parts, including the markings on the flippers and back.
    for obj in model.root.children:
        obj.data.transform(obj.matrix_local)
        obj.matrix_basis.identity()
        coords = np.empty(len(obj.data.vertices) * 3, dtype=np.float32)
        obj.data.vertices.foreach_get('co', coords)
        yield obj.data, coords.reshape(-1, 3).T


def smooth(x):
    u = np.clip(x, 0, 1)
    return u*u*(3-2*u)


def frog_kick(part, x, y, z, phase):
    # Recover with the feet tucked, turn them out, then snap them together.
    # Move the thigh as one volume. Blend only the shin between knee and ankle.
    beat = phase - .43*np.sin(phase)
    tuck = .5 - .5*np.cos(beat)
    sweep = np.sin(beat)
    side = np.sign(y)
    if part in ('Toe', 'Web', 'Shin', 'Haunch', 'Freckle', 'Foreleg'):
        hind = (x < 4) if part in ('Toe', 'Web') else part in ('Shin', 'Haunch', 'Freckle')
        ankle = smooth((5.32-x)/3.19) if part == 'Shin' else float(part in ('Toe', 'Web'))
        knee = 1-ankle
        hip = smooth((np.abs(y)-1.38)/.46) if part == 'Freckle' else 1
        spread = .61*tuck-.62*sweep
        flex = .44*tuck-.19*sweep
        reach = smooth((np.abs(y)-1.5)/1.56)
        toe = smooth((1.95-x)/1.42)
        dx = np.where(hind, 1.92*tuck*ankle+.48*tuck*knee+.24*toe*tuck,
                      reach*(.36*sweep-.74*tuck))
        dy = np.where(hind, (spread-.42)*ankle+flex*knee+toe*(.32*tuck-.21*sweep),
                      reach*(.32*sweep-.19*tuck))
        x = x + dx*hip
        y = y + side*dy*hip
        z = z + np.where(hind, -.52*tuck*ankle, .34*sweep*reach)
    return x-.13*tuck, y, z+.11*np.cos(beat)


def flight(part, x, y, z, phase):
    # Rotate the raised wing around the shoulder. The wrist folds later
    # than the elbow and the trailing vanes flex last.
    if part in ('Primary', 'Secondary', 'Greater covert', 'Shoulder', 'Mantle feather'):
        reach = np.maximum(0, np.abs(y)-.76)
        u = reach/6.46
        lag = .98*u + .17*(6.4-x)
        beat = phase-lag
        load = smooth(reach/1.6)
        angle = load*(.245-.275*np.cos(beat))
        height = z-.55
        span = reach*np.cos(angle)-height*np.sin(angle)
        z = .55+reach*np.sin(angle)+height*np.cos(angle)
        y = y + np.sign(y)*(span-reach)
        x = x + u*(1.03*np.sin(beat)-.35*(1-np.cos(beat)))
        z = z + .21*load*(6-x)*np.sin(beat-.55)
    elif part in ('Train', 'Sun eye', 'Sparkle'):
        t = smooth((4.5-x)/5)
        y = y*(1+.16*t*np.sin(phase-1.25))+.18*t*np.cos(phase)
        z = z + .69*t*np.sin(phase-1.1)
    elif part == 'Crest':
        z = z + .17*smooth((8.65-x)/1.3)*np.sin(phase-.55)
    return x, y, z-.23*np.cos(phase)


def swim_spine(slug, phase):
    # Integrate the local tangent from the shoulders back to the tail.
    # A travelling bend shortens the horizontal projection without stretching the spine.
    beats, strength, delay = {'tadpole': (2, .81, .94), 'goldfish': (1, .49, .72),
                              'shark': (1, .56, .64)}[slug]
    s = np.linspace(-3, 11, 701)
    u = np.clip((7-s)/8, 0, 1)
    angle = (.045+strength*u**1.45)*np.sin(beats*phase+delay*s)
    dx = np.cumsum(np.cos(angle)-1)*.02
    dy = np.cumsum(np.sin(angle))*.02
    return s, angle, dx-dx[500], dy-dy[500]+.064*np.sin(phase)


def bend_fish(part, x, y, z, phase, spine):
    s, angle, dx, dy = spine
    if part in ('Paddle', 'Hydrofoil'):
        spread = np.maximum(0, np.abs(y)-(1 if part == 'Hydrofoil' else 1.52))
        beat = phase-.55*spread
        stroke = spread*(.12 if part == 'Hydrofoil' else .37)
        x = x + stroke*np.sin(beat)
        y = y + np.sign(y)*stroke*np.sin(beat-.45)
        z = z + stroke*np.cos(beat)
    elif part == 'Fan':
        # Flex the two halves separately, with a delay at the outer tips.
        tip = smooth((3.5-x)/3.65)
        beat = phase+.61*x-.36*np.abs(y)
        y = y*(1+.15*tip*np.cos(beat))
        z = z + tip*.42*np.sin(beat)
        x = x + tip*(.79+.17*np.cos(beat))
    elif part == "Caudal":
        x = x + .076*smooth((1.65-x)/1.65)
    a = np.interp(x, s, angle)
    return x+np.interp(x, s, dx)-y*np.sin(a), y*np.cos(a)+np.interp(x, s, dy), z


def pose_fish(meshes, slug, phase):
    spine = swim_spine(slug, phase) if slug in ('tadpole', 'goldfish', 'shark') else None
    for mesh, (x, y, z) in meshes:
        part = mesh.name.split('.')[0]
        if spine:
            coords = bend_fish(part, x, y, z, phase, spine)
        elif slug == 'frog':
            coords = frog_kick(part, x, y, z, phase)
        elif slug == 'peng':
            coords = flight(part, x, y, z, phase)
        else:
            distance = np.clip((8 - x) / 8, 0, 1)
            wave = phase + .56 * x
            wing = np.maximum(0, np.abs(y) - 1.55) * np.clip((x - 1.2) / 1.6, 0, 1)
            stroke = wing * np.sin(phase + .6 * x - .26 * np.abs(y))
            sway, lift, flap = {'whale': (.54, 1.05, .21), 'kun': (.78, .68, .36)}[slug]
            dy = (.068 + sway * distance**2) * np.sin(wave)
            dz = lift * distance**2 * np.cos(wave) + flap * stroke
            dx = -.13 * distance**2 * np.cos(phase) * y + flap * .56 * stroke
            coords = x + dx, y + dy + .105 * np.sign(y) * stroke, z + dz
        points = np.column_stack(coords).astype(np.float32)
        mesh.vertices.foreach_set('co', points.ravel())
        mesh.update()


def sequence(slug):
    # Fixed sampling across the thin whiskers and the scale relief.
    cycles = model.scene.cycles
    cycles.samples = 256 if slug == 'shenlong' else 12
    cycles.use_denoising = cycles.use_adaptive_sampling = slug != 'shenlong'
    if slug == 'shenlong' and os.getenv('FISH_METAL') == '1':
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'METAL'
        prefs.refresh_devices()
        for device in prefs.devices:
            device.use = device.type == 'METAL'
        model.scene.cycles.device = 'GPU'
    else:
        model.scene.cycles.device = 'CPU'
    create(slug)
    lock_camera()
    meshes = list(rest_meshes())
    with tempfile.TemporaryDirectory() as folder:
        check = Path(folder) / 'wrap.png'
        for i in range(COUNT + 1):
            phase = tau * i / COUNT
            if slug == 'shenlong':
                from shenlong import animate
                animate(meshes, phase)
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
    model.scene.render.resolution_x = model.scene.render.resolution_y = TOP_SIZE
    for slug in selected:
        if slug not in SWIMMERS:
            raise ValueError(slug)
        sequence(slug)
    if set(selected) == set(SWIMMERS):
        subprocess.run([os.getenv('FISH_PYTHON', '/usr/bin/python3'),
                        str(Path(__file__).with_name('swim_sheet.py')), '--overview'], check=True)
