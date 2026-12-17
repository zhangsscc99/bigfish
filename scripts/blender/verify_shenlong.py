"""Check the saved dragon in Blender without writing back the animated pose."""
from math import tau
from pathlib import Path
import sys

import bpy
import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from shenlong import animate
from stages import TOP_PPU, STAGES


def points(mesh):
    coords = np.empty((len(mesh.vertices), 3), dtype='f')
    mesh.vertices.foreach_get('co', coords.ravel())
    return coords


def stations(mesh):
    motion = np.empty((len(mesh.vertices), 4), dtype='f')
    mesh.color_attributes['Motion'].data.foreach_get('color', motion.ravel())
    return motion[:, 0]


def inspect():
    group = bpy.data.collections['08 神龙 · shenlong']
    root = next(obj for obj in group.objects if obj.type == 'EMPTY')
    meshes = [(obj.data, points(obj.data)) for obj in root.children if obj.type == 'MESH']
    if any(obj.get('overhead_only') or obj.name.startswith(('Coil', 'Sol', 'Mist'))
           for obj in group.objects):
        raise ValueError('Unexpected geometry in Shenlong')
    px = root.scale.x * TOP_PPU
    span = (max(a[:, 0].max() for _, a in meshes) - min(a[:, 0].min() for _, a in meshes))*px
    if abs(span - STAGES[-1][2]*TOP_PPU) > .01:
        raise ValueError(f'Unexpected horizontal span: {span}')
    print(f'{sum(len(a) for _, a in meshes)} vertices, {span:.3f} px')

    # Average opposite sides of each cross section. Find the rings nearest
    # the shoulder and hip using the same attachment coordinates as the feet.
    body, palms, nose = (group.objects[name].data for name in ('Spine hide', 'Palm', 'Nose'))
    rings = np.unique(stations(body))
    anchors = np.unique(stations(palms))
    joints = [np.argmin(abs(rings-s)) for s in anchors]
    limbs, claws = (group.objects[name].data for name in ('Limb hide', 'Talons'))
    # The swept surfaces have quad sides and two polygon caps per segment.
    # Each foot has one arm ending at the palm and four individual hooks.
    def caps(mesh, count):
        ends = [p.vertices[:] for p in mesh.polygons if len(p.vertices) > 4]
        if len(ends) != 2*count:
            raise ValueError(f'Expected {count} sweeps in {mesh.name}')
        return np.array(ends).reshape(count, 2, -1)

    sockets = caps(limbs, 4)
    tips = caps(claws, 16)[:,1]
    openings = []
    travel = []
    for i in range(37):
        animate(meshes, tau*i/36)
        if i in (0, 36):
            error = max(abs(points(mesh)-rest).max() for mesh, rest in meshes)
            print(f'{i*10} degrees, maximum vertex error {error:.8f}')
            if error > .0001:
                raise ValueError('Loop differs from the saved rest pose')
        spine = points(body).reshape(len(rings), -1, 3).mean(axis=1)
        if not (np.all(np.diff(spine[:, 0]) < 0) and points(nose)[:, 0].min() > spine[0, 0]):
            raise ValueError(f'Expected a right-facing swimmer at frame {i+1}')
        hands = points(palms).reshape(2, 2, -1, 3).mean(axis=2)
        roots, wrists = points(limbs)[sockets].mean(axis=2).transpose(1,0,2)
        if not np.allclose(wrists, hands.reshape(4,3), atol=.001):
            raise ValueError(f'Detached wrist at frame {i+1}')
        if np.any(np.linalg.norm(roots-spine[joints].repeat(2,axis=0),axis=1)>25):
            raise ValueError(f'Limb root outside trunk core at frame {i+1}')
        hooks = points(claws)[tips,:2].mean(axis=1).reshape(4,4,2)
        openings.append(np.linalg.norm(hooks[:,0]-hooks[:,3],axis=1)*px)
        for pair, joint in zip(hands, joints):
            if not pair[0, 1] > spine[joint, 1] > pair[1, 1]:
                raise ValueError(f'Feet crossed the spine at frame {i+1}')
        travel.append([points(nose)[:, 1].mean(), *spine[joints, 1], spine[-1, 1]])
    ranges = np.ptp(travel, axis=0)*px
    spread = np.ptp(openings, axis=0)
    print('Change in opposing tip span per foot (px)', spread)
    if np.any(spread < 1):
        raise ValueError('Missing toe motion')
    print('Lateral travel in px (nose, shoulder, hip, tail)', ranges)
    if ranges[-1] <= ranges[0]:
        raise ValueError('Expected a larger sweep at the tail')


if __name__ == '__main__':
    inspect()
