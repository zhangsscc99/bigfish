import math, sys
import bpy
from mathutils import Vector, noise as mnoise

OUT = sys.argv[sys.argv.index('--') + 1]

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.samples = 128
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 6
sc.cycles.transmission_bounces = 6
sc.cycles.caustics_reflective = True
sc.cycles.caustics_refractive = True
sc.view_settings.view_transform = 'Standard'
sc.view_settings.look = 'None'
sc.view_settings.exposure = -0.35
sc.render.resolution_x = 1024
sc.render.resolution_y = 1024
sc.render.image_settings.file_format = 'PNG'

w = bpy.data.worlds.new('W'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.55, 0.72, 0.95, 1)
w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.45

# --- sand floor ---
N = 120
SIZE = 16
bpy.ops.mesh.primitive_grid_add(x_subdivisions=N, y_subdivisions=N, size=SIZE, location=(0, 0, -1.2))
sand = bpy.context.object; sand.name = 'Seabed'
sm = bpy.data.materials.new('Sand'); sm.use_nodes = True
nt = sm.node_tree; bsdf = nt.nodes['Principled BSDF']
tc = nt.nodes.new('ShaderNodeTexCoord')
n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 0.5; n.inputs['Detail'].default_value = 3.0; n.inputs['Roughness'].default_value = 0.5
nt.links.new(tc.outputs['Object'], n.inputs['Vector'])
cr = nt.nodes.new('ShaderNodeValToRGB')
cr.color_ramp.elements[0].position = 0.30; cr.color_ramp.elements[0].color = (0.55, 0.70, 0.80, 1)
cr.color_ramp.elements[1].position = 0.72; cr.color_ramp.elements[1].color = (0.88, 0.95, 0.99, 1)
wv = nt.nodes.new('ShaderNodeTexWave'); wv.wave_type='BANDS'; wv.inputs['Scale'].default_value=1.9; wv.inputs['Distortion'].default_value=2.4; wv.inputs['Detail'].default_value=2.0
nt.links.new(tc.outputs['Object'], wv.inputs['Vector'])
mxf = nt.nodes.new('ShaderNodeMath'); mxf.operation='ADD'
nt.links.new(n.outputs['Fac'], mxf.inputs[0]); nt.links.new(wv.outputs['Fac'], mxf.inputs[1])
mul = nt.nodes.new('ShaderNodeMath'); mul.operation='MULTIPLY'; mul.inputs[1].default_value=0.5
nt.links.new(mxf.outputs['Value'], mul.inputs[0])
nt.links.new(n.outputs['Fac'], cr.inputs['Fac']); nt.links.new(cr.outputs['Color'], bsdf.inputs['Base Color'])
bsdf.inputs['Roughness'].default_value = 0.8
# grain bump
n2 = nt.nodes.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value = 14.0; n2.inputs['Detail'].default_value = 3.0
nt.links.new(tc.outputs['Object'], n2.inputs['Vector'])
bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.2
nt.links.new(n2.outputs['Fac'], bump.inputs['Height']); nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
sand.data.materials.append(sm)
sand.cycles.is_caustics_receiver = True

# --- water: fBm noise height field ---
bpy.ops.mesh.primitive_grid_add(x_subdivisions=300, y_subdivisions=300, size=SIZE, location=(0, 0, 0))
water = bpy.context.object; water.name = 'WaterSurface'
me = water.data
f1 = 0.42
for v in me.vertices:
    x, y = v.co.x, v.co.y
    # two-layer hetero noise: broad swell + sharper wind chop, slightly stretched by wind (y direction)
    p1 = Vector((x * f1 * 0.8, y * f1 * 0.5, 3.1))
    h1 = mnoise.fractal(p1, 0.9, 2.0, 4)
    p2 = Vector((x * 2.1, y * 1.4, 8.7))
    h2 = mnoise.fractal(p2, 0.7, 2.1, 3)
    v.co.z = 0.13 * h1 + 0.008 * h2
for p in me.polygons:
    p.use_smooth = True
wm = bpy.data.materials.new('Water'); wm.use_nodes = True
b = wm.node_tree.nodes['Principled BSDF']
b.inputs['Base Color'].default_value = (0.42, 0.76, 0.98, 1)
b.inputs['Transmission Weight'].default_value = 1.0
b.inputs['Roughness'].default_value = 0.02
b.inputs['IOR'].default_value = 1.333
water.data.materials.append(wm)
water.cycles.is_caustics_caster = True

# --- sun ---
ld = bpy.data.lights.new('Sun', 'SUN'); ld.energy = 3.6; ld.angle = math.radians(1.4); ld.color = (1, 0.98, 0.95)
ld.cycles.is_caustics_light = True
sun = bpy.data.objects.new('Sun', ld); sc.collection.objects.link(sun)
sun.rotation_euler = (math.radians(34), 0, math.radians(30))

# --- camera ---
cd = bpy.data.cameras.new('Cam'); cd.type = 'ORTHO'; cd.ortho_scale = 6.4
cam = bpy.data.objects.new('Cam', cd); sc.collection.objects.link(cam)
cam.location = (0, 0, 6); sc.camera = cam

sc.render.resolution_x = 1024
sc.render.resolution_y = 1024
sc.render.filepath = f'{OUT}/L-tile-real.png'
bpy.ops.render.render(write_still=True)
sc.render.resolution_x = 720
sc.render.resolution_y = 1560
sc.render.filepath = f'{OUT}/L-phone-real.png'
bpy.ops.render.render(write_still=True)
print('DONE')
