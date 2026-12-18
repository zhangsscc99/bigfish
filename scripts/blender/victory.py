"""Blender -b assets/blender/bigfish-assets.blend -P scripts/blender/victory.py
Repose only the in-memory Bind mesh. The game rig and sprites stay untouched.
"""
from pathlib import Path
import sys
import bpy
import numpy as np
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from shenlong import LEGS, spline

# Follow the head towards the tail. Samples are approximately one neck diameter apart.
keys = [(55,-47,-10), (0,0,0), (-62,48,18), (-152,70,-6),
        (-214,65,-74), (-194,54,-151), (-116,58,-194), (-34,84,-218),
        (36,126,-259), (-15,175,-300), (-94,152,-350), (-190,122,-330),
        (-257,98,-259), (-320,80,-216), (-400,90,-246)]
points = np.array([spline(keys, t) for t in np.linspace(0, 1, 1+80*(len(keys)-1))])
forward = -np.gradient(points, axis=0)
forward /= np.linalg.norm(forward, axis=1)[:,None]
side = np.cross([0,0,1], forward)
side /= np.linalg.norm(side, axis=1)[:,None]
up = np.cross(forward, side)

def pose(mesh):
    n = len(mesh.vertices)
    base, weights = np.empty((n,3),'f'), np.empty((n,4),'f')
    mesh.attributes['Bind'].data.foreach_get('vector',base.ravel())
    mesh.color_attributes['Motion'].data.foreach_get('color',weights.ravel())
    x,y,z = base.T
    s,w,delay,_ = weights.T
    x += s
    part = mesh.name.split('.')[0]
    if part in ('Antler','Ivory ridge','Burr'):
        z += np.maximum(0,-x)*.24
    if part == 'Whiskers':
        z += np.where(abs(delay)==1,1,.6)*np.where(delay>0, -130, 45)*np.sin(w*3.7)*w
        x += 9*np.sin(w*5) + np.where(delay>0, -30*w, 0)
    if part in LEGS:
        x += np.where(s < 400, np.where(y>0, w*29, -w*125), -w*64)
        z -= np.where(s < 400, w*35, -w*61)
    if part == 'Tail':
        y,z = -z,y
    roll = np.interp(s, [0,100,230,335,500,710,935],[0,0,-.35,-1.12,-1.03,-.52,0])
    y,z = np.cos(roll)*y-np.sin(roll)*z,np.sin(roll)*y+np.cos(roll)*z
    # Taper into depth, exaggerating the head in the foreground.
    scale = np.interp(s,[0,180,600,940],[1.33,1,.85,.66])
    idx = s+80
    i = idx.astype(int)
    def sample(v):
        return v[i]+(v[i+1]-v[i])*(idx-i)[:,None]
    posed = sample(points) + (sample(forward)*x[:,None]+sample(side)*y[:,None]+sample(up)*z[:,None])*scale[:,None]
    mesh.vertices.foreach_set('co',posed.astype('f').ravel())
    mesh.update()
    return posed

scene = bpy.context.scene
for group in scene.collection.children:
    group.hide_render = not group.name.startswith('08 ')
    if group.hide_render:
        continue
    root = next(o for o in group.objects if o.type == 'EMPTY')
    root.location = (0,0,0)
    root.scale = (.02,)*3
    coords = np.vstack([pose(o.data) for o in group.objects if o.type=='MESH'])*.02

lo,hi = coords.min(axis=0),coords.max(axis=0)
camera = scene.camera
camera.location = Vector((lo+hi)*.5)+Vector((0,-30,0))
camera.rotation_euler = Vector((0,1,0)).to_track_quat('-Z','Y').to_euler()
camera.data.type = 'ORTHO'
camera.data.ortho_scale = max((hi-lo)[[0,2]])*1.02
scene.world.node_tree.nodes['Background'].inputs[1].default_value = .32
for name,direction,power,tint in [
    ('Apricot', (5,-6,8), 3.6, (1,.87,.72)),
    ('Sky', (-4,-6,-2), 1.25, (.75,.78,1)),
    ('Rim', (-3,5,5), 8, (1,.47,.16)),
]:
    lamp = scene.objects[name]
    lamp.rotation_euler = Vector(direction).to_track_quat('Z','Y').to_euler()
    lamp.data.energy = power
    lamp.data.color = tint
    lamp.data.angle = .38
scene.render.film_transparent = True
scene.render.image_settings.file_format = 'WEBP'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.image_settings.quality = 92
scene.render.resolution_percentage = 100
scene.render.resolution_x = scene.render.resolution_y = 1440
scene.cycles.samples = 24
scene.render.filepath = str(Path(__file__).resolve().parents[2]/'assets/renders/shenlong-coiled.webp')
bpy.ops.render.render(write_still=True)
