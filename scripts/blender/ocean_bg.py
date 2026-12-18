"""Stylized top-down ocean map background — Blender 4.5 (Cycles, procedural shader).

Usage:
  blender -b -P scripts/blender/ocean_bg.py -- <outdir> [variant ...]

Renders three colorways of the infinite-ocean playfield background (review pass):
  A 碧海琉璃  B 靛蓝静渊  C 暮金碧潮
Each variant writes:
  <outdir>/<key>-tile.png   (1024 x 1024, square swatch)
  <outdir>/<key>-phone.png  (720 x 1560, 1:1 vertical game framing)
Also saves the scene to assets/blender/ocean-bg.blend.

Design notes:
  Coordinates are object-space on a 30-unit plane; the camera views a 12-unit frame
  (ortho_scale = 12). Cell scale below is expressed in 1/units so caustics read as
  hand-painted light webs (about 6-8 cells across a phone width), not fine mosaic.
  Layers: deep base gradient -> radial depth falloff -> soft swell -> light pools ->
          caustic web (masked by pools so some areas glow, others rest) -> halo -> motes.
"""
import sys
from pathlib import Path

import bpy

ROOT = Path(__file__).resolve().parents[2]

VARIANTS = {
    'A': {
        'name': '碧海琉璃',
        'base': ['#03151f', '#082f3c', '#115c66'],
        'deep': '#020c14',
        'pool': '#1a8e90',
        'pool_gain': 0.34,
        'caustic': '#b6fff1',
        'caustic_gain': 0.84,
        'sparkle': '#d8f4ff',
        'sparkle_gain': 0.0,
        'radial': [0.48, 0.86, 1.08],
        'swell': 0.07,
        'cell': 1.15,
    },
    'B': {
        'name': '靛蓝静渊',
        'base': ['#030b1b', '#071b36', '#0d3358'],
        'deep': '#02060f',
        'pool': '#1a5c99',
        'pool_gain': 0.36,
        'caustic': '#9fe4ff',
        'caustic_gain': 0.82,
        'sparkle': '#d6ebff',
        'sparkle_gain': 0.0,
        'radial': [0.48, 0.86, 1.08],
        'swell': 0.065,
        'cell': 1.15,
    },
    'C': {
        'name': '暮金碧潮',
        'base': ['#041c21', '#0a3a3b', '#15665c'],
        'deep': '#031216',
        'pool': '#d8a85f',
        'pool_gain': 0.26,
        'caustic': '#b5ffe9',
        'caustic_gain': 0.82,
        'sparkle': '#ffe6b8',
        'sparkle_gain': 0.0,
        'radial': [0.48, 0.86, 1.08],
        'swell': 0.07,
        'cell': 1.15,
        'warm_sheen': '#f2b463',
        'warm_gain': 0.16,
    },
}


def srgb(hexstr, alpha=1.0):
    h = hexstr.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    lin = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return (lin[0], lin[1], lin[2], alpha)


def new_node(nt, kind, loc=(0, 0), **props):
    n = nt.nodes.new(kind)
    n.location = loc
    for k, v in props.items():
        setattr(n, k, v)
    return n


def ramp(nt, loc, stops, interp='LINEAR'):
    n = new_node(nt, 'ShaderNodeValToRGB', loc)
    cr = n.color_ramp
    cr.interpolation = interp
    while len(cr.elements) > 1:
        cr.elements.remove(cr.elements[-1])
    for i, (pos, col) in enumerate(stops):
        el = cr.elements[0] if i == 0 else cr.elements.new(pos)
        el.position = pos
        el.color = col
    return n


def mix(nt, loc, blend, fac=1.0):
    n = new_node(nt, 'ShaderNodeMixRGB', loc, blend_type=blend)
    n.inputs['Fac'].default_value = fac
    return n


def gray(v):
    return (v, v, v, 1.0)


def build_material(cfg):
    mat = bpy.data.materials.new('ocean_' + cfg['name'])
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = new_node(nt, 'ShaderNodeOutputMaterial', (1900, 0))
    emis = new_node(nt, 'ShaderNodeEmission', (1600, 0))
    nt.links.new(emis.outputs['Emission'], out.inputs['Surface'])

    tc = new_node(nt, 'ShaderNodeTexCoord', (-1700, 0))
    mapping = new_node(nt, 'ShaderNodeMapping', (-1500, 0))
    mapping.inputs['Scale'].default_value = (1.0, 0.84, 1.0)
    nt.links.new(tc.outputs['Object'], mapping.inputs['Vector'])

    S = cfg['cell']

    # ---- domain warp (large organic bends of the light web) ----
    wn = new_node(nt, 'ShaderNodeTexNoise', (-1300, 260))
    wn.inputs['Scale'].default_value = 0.55 * S
    wn.inputs['Detail'].default_value = 3.0
    wn.inputs['Roughness'].default_value = 0.58
    nt.links.new(mapping.outputs['Vector'], wn.inputs['Vector'])
    wsub = new_node(nt, 'ShaderNodeVectorMath', (-1100, 260), operation='SUBTRACT')
    wsub.inputs[1].default_value = (0.5, 0.5, 0.5)
    nt.links.new(wn.outputs['Color'], wsub.inputs[0])
    wsc = new_node(nt, 'ShaderNodeVectorMath', (-940, 260), operation='SCALE')
    wsc.inputs['Scale'].default_value = 1.15 / S
    nt.links.new(wsub.outputs['Vector'], wsc.inputs[0])
    p2 = new_node(nt, 'ShaderNodeVectorMath', (-780, 120), operation='ADD')
    nt.links.new(mapping.outputs['Vector'], p2.inputs[0])
    nt.links.new(wsc.outputs['Vector'], p2.inputs[1])

    # ---- light-pool mask (where sunlight lands; elsewhere the water rests) ----
    pn = new_node(nt, 'ShaderNodeTexNoise', (-1300, -140))
    pn.inputs['Scale'].default_value = 0.19
    pn.inputs['Detail'].default_value = 2.4
    pn.inputs['Roughness'].default_value = 0.52
    nt.links.new(mapping.outputs['Vector'], pn.inputs['Vector'])
    pool = ramp(nt, (-1100, -140), [
        (0.38, gray(0.04)),
        (0.54, gray(0.42)),
        (0.70, gray(1.0)),
    ])
    nt.links.new(pn.outputs['Fac'], pool.inputs['Fac'])

    # ---- caustic web: big Voronoi cells, thin glowing edges ----
    v1 = new_node(nt, 'ShaderNodeTexVoronoi', (-560, 380))
    v1.voronoi_dimensions = '2D'
    v1.feature = 'DISTANCE_TO_EDGE'
    v1.inputs['Scale'].default_value = S
    v1.inputs['Randomness'].default_value = 1.0
    nt.links.new(p2.outputs['Vector'], v1.inputs['Vector'])
    web = ramp(nt, (-380, 380), [
        (0.000, gray(1.0)),
        (0.004, gray(1.0)),
        (0.012, gray(0.72)),
        (0.030, gray(0.24)),
        (0.060, gray(0.05)),
        (0.120, gray(0.0)),
    ])
    nt.links.new(v1.outputs['Distance'], web.inputs['Fac'])
    # halo: wider soft bloom around the web
    halo = ramp(nt, (-380, 640), [
        (0.000, gray(0.38)),
        (0.050, gray(0.15)),
        (0.150, gray(0.0)),
    ])
    nt.links.new(v1.outputs['Distance'], halo.inputs['Fac'])
    halo_gain = mix(nt, (-180, 640), 'MULTIPLY', 1.0)
    halo_gain.inputs['Color2'].default_value = gray(0.6)
    nt.links.new(halo.outputs['Color'], halo_gain.inputs['Color1'])
    web_plus = mix(nt, (0, 500), 'ADD')
    nt.links.new(web.outputs['Color'], web_plus.inputs['Color1'])
    nt.links.new(halo_gain.outputs['Color'], web_plus.inputs['Color2'])
    wn2 = new_node(nt, 'ShaderNodeTexNoise', (-360, 180))
    wn2.inputs['Scale'].default_value = 1.0 * S
    wn2.inputs['Detail'].default_value = 2.0
    wn2.inputs['Roughness'].default_value = 0.5
    nt.links.new(mapping.outputs['Vector'], wn2.inputs['Vector'])
    wmod = ramp(nt, (-180, 180), [
        (0.34, gray(0.35)),
        (0.62, gray(1.0)),
    ])
    nt.links.new(wn2.outputs['Fac'], wmod.inputs['Fac'])
    web_mod = mix(nt, (60, 420), 'MULTIPLY')
    nt.links.new(web_plus.outputs['Color'], web_mod.inputs['Color1'])
    nt.links.new(wmod.outputs['Color'], web_mod.inputs['Color2'])
    web_masked = mix(nt, (180, 500), 'MULTIPLY')
    nt.links.new(web_mod.outputs['Color'], web_masked.inputs['Color1'])
    nt.links.new(pool.outputs['Color'], web_masked.inputs['Color2'])
    # calm the bright web right where the player swims (centre of view), stronger toward the rim
    g2 = new_node(nt, 'ShaderNodeTexGradient', (-360, 1420), gradient_type='SPHERICAL')
    nt.links.new(tc.outputs['Object'], g2.inputs['Vector'])
    calm = ramp(nt, (-180, 1420), [
        (0.00, gray(0.42)),
        (0.58, gray(0.68)),
        (1.00, gray(0.95)),
    ])
    nt.links.new(g2.outputs['Fac'], calm.inputs['Fac'])
    web_calm = mix(nt, (300, 640), 'MULTIPLY')
    nt.links.new(web_masked.outputs['Color'], web_calm.inputs['Color1'])
    nt.links.new(calm.outputs['Color'], web_calm.inputs['Color2'])
    web_masked = web_calm
    web_col = mix(nt, (360, 500), 'MULTIPLY')
    web_col.inputs['Color2'].default_value = srgb(cfg['caustic'])
    nt.links.new(web_masked.outputs['Color'], web_col.inputs['Color1'])
    web_final = mix(nt, (540, 500), 'MULTIPLY', 1.0)
    web_final.inputs['Color2'].default_value = gray(cfg['caustic_gain'])
    nt.links.new(web_col.outputs['Color'], web_final.inputs['Color1'])

    # ---- base sea colour field ----
    bn = new_node(nt, 'ShaderNodeTexNoise', (-1100, -440))
    bn.inputs['Scale'].default_value = 0.16
    bn.inputs['Detail'].default_value = 3.5
    bn.inputs['Roughness'].default_value = 0.55
    nt.links.new(mapping.outputs['Vector'], bn.inputs['Vector'])
    base_ramp = ramp(nt, (-900, -440), [
        (0.32, srgb(cfg['base'][0])),
        (0.52, srgb(cfg['base'][1])),
        (0.74, srgb(cfg['base'][2])),
    ])
    nt.links.new(bn.outputs['Fac'], base_ramp.inputs['Fac'])

    # deep patches: where broad noise is low, sink towards ink
    deep_n = new_node(nt, 'ShaderNodeTexNoise', (-1100, -720))
    deep_n.inputs['Scale'].default_value = 0.11
    deep_n.inputs['Detail'].default_value = 2.0
    deep_n.inputs['Roughness'].default_value = 0.5
    nt.links.new(mapping.outputs['Vector'], deep_n.inputs['Vector'])
    deep_mask = ramp(nt, (-900, -720), [
        (0.30, gray(1.0)),
        (0.50, gray(0.0)),
    ])
    nt.links.new(deep_n.outputs['Fac'], deep_mask.inputs['Fac'])
    deep_col = mix(nt, (-660, -720), 'MULTIPLY')
    deep_col.inputs['Color2'].default_value = srgb(cfg['deep'])
    nt.links.new(deep_mask.outputs['Color'], deep_col.inputs['Color1'])
    deep_mix = mix(nt, (-460, -520), 'MIX')
    nt.links.new(deep_col.outputs['Color'], deep_mix.inputs['Color2'])
    nt.links.new(base_ramp.outputs['Color'], deep_mix.inputs['Color1'])
    nt.links.new(ramp(nt, (-660, -920), [(0.0, gray(0.42)), (1.0, gray(0.42))]).outputs['Color'], deep_mix.inputs['Fac'])

    # radial depth falloff (screen centre a touch brighter)
    grad = new_node(nt, 'ShaderNodeTexGradient', (-1100, -1080), gradient_type='SPHERICAL')
    nt.links.new(tc.outputs['Object'], grad.inputs['Vector'])
    r_ramp = ramp(nt, (-900, -1080), [
        (0.00, gray(cfg['radial'][0])),
        (0.55, gray(cfg['radial'][1])),
        (0.95, gray(cfg['radial'][2])),
    ])
    nt.links.new(grad.outputs['Fac'], r_ramp.inputs['Fac'])
    base_rad = mix(nt, (-260, -560), 'MULTIPLY')
    nt.links.new(deep_mix.outputs['Color'], base_rad.inputs['Color1'])
    nt.links.new(r_ramp.outputs['Color'], base_rad.inputs['Color2'])

    # soft swell bands
    sw = new_node(nt, 'ShaderNodeTexNoise', (-660, -1260))
    sw.inputs['Scale'].default_value = 0.46
    sw.inputs['Detail'].default_value = 1.4
    sw.inputs['Roughness'].default_value = 0.45
    nt.links.new(mapping.outputs['Vector'], sw.inputs['Vector'])
    sw_ramp = ramp(nt, (-460, -1260), [
        (0.30, gray(1 - cfg['swell'])),
        (0.70, gray(1 + cfg['swell'] * 0.4)),
    ])
    nt.links.new(sw.outputs['Fac'], sw_ramp.inputs['Fac'])
    base_sw = mix(nt, (-80, -640), 'MULTIPLY')
    nt.links.new(base_rad.outputs['Color'], base_sw.inputs['Color1'])
    nt.links.new(sw_ramp.outputs['Color'], base_sw.inputs['Color2'])

    # ---- light pools glow ----
    pool_col = mix(nt, (180, -160), 'MULTIPLY')
    pool_col.inputs['Color2'].default_value = srgb(cfg['pool'])
    nt.links.new(pool.outputs['Color'], pool_col.inputs['Color1'])
    pool_gain = mix(nt, (360, -160), 'MULTIPLY', 1.0)
    pool_gain.inputs['Color2'].default_value = gray(cfg['pool_gain'])
    nt.links.new(pool_col.outputs['Color'], pool_gain.inputs['Color1'])

    sum1 = mix(nt, (720, -260), 'ADD')
    nt.links.new(base_sw.outputs['Color'], sum1.inputs['Color1'])
    nt.links.new(web_final.outputs['Color'], sum1.inputs['Color2'])
    sum2 = mix(nt, (900, -260), 'ADD')
    nt.links.new(sum1.outputs['Color'], sum2.inputs['Color1'])
    nt.links.new(pool_gain.outputs['Color'], sum2.inputs['Color2'])
    last = sum2

    # optional warm sheen in the same light pools (variant C)
    if 'warm_sheen' in cfg:
        warm_col = mix(nt, (540, 160), 'MULTIPLY')
        warm_col.inputs['Color2'].default_value = srgb(cfg['warm_sheen'])
        nt.links.new(pool.outputs['Color'], warm_col.inputs['Color1'])
        warm_gain = mix(nt, (720, 160), 'MULTIPLY', 1.0)
        warm_gain.inputs['Color2'].default_value = gray(cfg['warm_gain'])
        nt.links.new(warm_col.outputs['Color'], warm_gain.inputs['Color1'])
        sum3 = mix(nt, (1080, -160), 'ADD')
        nt.links.new(last.outputs['Color'], sum3.inputs['Color1'])
        nt.links.new(warm_gain.outputs['Color'], sum3.inputs['Color2'])
        last = sum3

    # ---- plankton motes ----
    sv = new_node(nt, 'ShaderNodeTexVoronoi', (-360, 980))
    sv.voronoi_dimensions = '2D'
    sv.feature = 'F1'
    sv.inputs['Scale'].default_value = 1.7
    sv.inputs['Randomness'].default_value = 1.0
    nt.links.new(p2.outputs['Vector'], sv.inputs['Vector'])
    s_ramp = ramp(nt, (-170, 980), [
        (0.000, gray(0.9)),
        (0.070, gray(0.5)),
        (0.170, gray(0.0)),
    ])
    nt.links.new(sv.outputs['Distance'], s_ramp.inputs['Fac'])
    mn = new_node(nt, 'ShaderNodeTexNoise', (-360, 1220))
    mn.inputs['Scale'].default_value = 0.30
    mn.inputs['Detail'].default_value = 2.0
    nt.links.new(mapping.outputs['Vector'], mn.inputs['Vector'])
    m_ramp = ramp(nt, (-170, 1220), [
        (0.60, gray(0.0)),
        (0.72, gray(1.0)),
    ])
    nt.links.new(mn.outputs['Fac'], m_ramp.inputs['Fac'])
    s_mul = mix(nt, (40, 1080), 'MULTIPLY')
    nt.links.new(s_ramp.outputs['Color'], s_mul.inputs['Color1'])
    nt.links.new(m_ramp.outputs['Color'], s_mul.inputs['Color2'])
    s_mul2 = mix(nt, (120, 1160), 'MULTIPLY')
    nt.links.new(s_mul.outputs['Color'], s_mul2.inputs['Color1'])
    nt.links.new(pool.outputs['Color'], s_mul2.inputs['Color2'])
    s_mul = s_mul2
    s_col = mix(nt, (220, 1080), 'MULTIPLY')
    s_col.inputs['Color2'].default_value = srgb(cfg['sparkle'])
    nt.links.new(s_mul.outputs['Color'], s_col.inputs['Color1'])
    s_gain = mix(nt, (400, 1080), 'MULTIPLY', 1.0)
    s_gain.inputs['Color2'].default_value = gray(cfg['sparkle_gain'])
    nt.links.new(s_col.outputs['Color'], s_gain.inputs['Color1'])
    sum4 = mix(nt, (1260, 0), 'ADD')
    nt.links.new(last.outputs['Color'], sum4.inputs['Color1'])
    nt.links.new(s_gain.outputs['Color'], sum4.inputs['Color2'])

    nt.links.new(sum4.outputs['Color'], emis.inputs['Color'])
    emis.inputs['Strength'].default_value = 1.0
    return mat


def setup_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 64
    scene.cycles.max_bounces = 1
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    scene.render.resolution_percentage = 100

    bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, 0))
    plane = bpy.context.object
    plane.name = 'OceanBackground'
    mat = bpy.data.materials.new('ocean_placeholder')
    mat.use_nodes = True
    plane.data.materials.append(mat)

    cam_data = bpy.data.cameras.new('TopCam')
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = 12.0
    cam = bpy.data.objects.new('TopCam', cam_data)
    scene.collection.objects.link(cam)
    cam.location = (0, 0, 10)
    cam.rotation_euler = (0, 0, 0)
    scene.camera = cam
    return scene, plane, cam


def render_variant(scene, plane, cam, cfg, outdir):
    mat = build_material(cfg)
    plane.data.materials.clear()
    plane.data.materials.append(mat)

    scene.render.resolution_x = 1024
    scene.render.resolution_y = 1024
    cam.data.ortho_scale = 12.0
    scene.render.filepath = str(outdir / (cfg['key'] + '-tile.png'))
    bpy.ops.render.render(write_still=True)

    scene.render.resolution_x = 720
    scene.render.resolution_y = 1560
    cam.data.ortho_scale = 12.0
    scene.render.filepath = str(outdir / (cfg['key'] + '-phone.png'))
    bpy.ops.render.render(write_still=True)


def main():
    argv = sys.argv
    args = argv[argv.index('--') + 1:] if '--' in argv else []
    outdir = Path(args[0]) if args else ROOT / 'docs' / 'ocean-bg-review'
    keys = [a.upper() for a in args[1:]] or list(VARIANTS.keys())
    outdir.mkdir(parents=True, exist_ok=True)

    scene, plane, cam = setup_scene()
    for key in keys:
        cfg = dict(VARIANTS[key])
        cfg['key'] = key
        print('RENDER', key, cfg['name'])
        render_variant(scene, plane, cam, cfg, outdir)

    blend_dir = ROOT / 'assets' / 'blender'
    blend_dir.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_dir / 'ocean-bg.blend'))
    print('SAVED', blend_dir / 'ocean-bg.blend')


if __name__ == '__main__':
    main()
