"""Render the saved nine-stage scene from +Z. Never save the in-memory layout."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'assets/renders'
WIDTH, HEIGHT = 3600, 2250
PPU = 100  # Same pixels per model unit as the side plate.
# Image coordinates of each specimen and the baseline area for its caption.
LAYOUT = [
    (186, 396, 538), (441, 396, 538), (730, 396, 538),
    (1080, 396, 538), (1528, 396, 538),
    (443, 850, 1067), (1298, 850, 1067),
    (911, 1630, 2121), (2690, 1090, 2121),
]


def render_top():
    import bpy
    from mathutils import Vector

    scene = bpy.context.scene
    camera = scene.camera
    camera.data.type = 'ORTHO'
    camera.rotation_euler = (0, 0, 0)  # Local -Z points down, +X stays right.
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.resolution_percentage = 100
    scene.cycles.samples = 20

    # A grazing rim separates overlapping feathers. Keep the pale crown detailed.
    scene.world.node_tree.nodes['Background'].inputs[1].default_value = .46
    for name, direction, power, angle in [
        ('Apricot', (-5, 8, 6), 3.48, .48),
        ('Sky', (6, -4, 4), 1.48, .68),
        ('Rim', (-2, -6, 2.5), 2.55, .35),
    ]:
        lamp = scene.objects[name]
        lamp.rotation_euler = Vector(direction).to_track_quat('Z', 'Y').to_euler()
        lamp.data.energy = power
        lamp.data.angle = angle

    def expose(path, center, span, width, height):
        camera.location = center + Vector((0, 0, 68))
        camera.data.ortho_scale = span
        scene.render.resolution_x = width
        scene.render.resolution_y = height
        scene.render.filepath = str(path)
        bpy.ops.render.render(write_still=True)

    OUT.mkdir(parents=True, exist_ok=True)
    groups = sorted(scene.collection.children, key=lambda c: c.name)
    if len(groups) != len(LAYOUT):
        raise ValueError('Expected nine collections in bigfish-assets.blend')
    for group in groups:
        group.hide_render = True

    labels = []
    for i, (group, (x, y, _)) in enumerate(zip(groups, LAYOUT), 1):
        caption, slug = group.name.split(' · ')
        labels.append(caption)
        points = [obj.matrix_world @ v.co for obj in group.objects
                  if obj.type == 'MESH' for v in obj.data.vertices]
        low = Vector([min(axis) for axis in zip(*points)])
        high = Vector([max(axis) for axis in zip(*points)])
        center = (low + high) / 2
        length = high.x - low.x
        if abs(length - 2 ** ((i - 1) / 2)) > .0001:
            raise ValueError(f'Unexpected body length for {caption}')
        group.hide_render = False
        expose(OUT / f'top-{i:02d}-{slug}.png', center,
               max(length, high.y - low.y) * 1.11, 1024, 1024)
        group.hide_render = True

        # Translate whole groups only. Preserve original scale and pose.
        root = next(obj for obj in group.objects if obj.type == 'EMPTY')
        target = Vector(((x - WIDTH / 2) / PPU, (HEIGHT / 2 - y) / PPU, 0))
        root.location += target - center

    for group in groups:
        group.hide_render = False
    with tempfile.TemporaryDirectory() as tmp:
        plate = Path(tmp) / 'plate.png'
        expose(plate, Vector((0, 0, 0)), WIDTH / PPU, WIDTH, HEIGHT)
        # Pillow lives in the same external Python environment as sheets.py.
        subprocess.run([os.environ.get('FISH_PYTHON', '/usr/bin/python3'),
                        __file__, '--typeset', str(plate), *labels], check=True)


def typeset(plate, labels):
    """Match the side sheet's typography and ocean palette without running its exporter."""
    from math import exp, sin
    import random
    from PIL import Image, ImageDraw, ImageFont

    ivory, gold, aqua, rule = '#F2FBFA', '#FFD383', '#87D7DE', '#33596D'

    def font(size, cn=False):
        face = 'Hiragino Sans GB' if cn else 'Avenir Next'
        return ImageFont.truetype(f'/System/Library/Fonts/{face}.ttc', size, index=2)

    # Soft bands of light, suspended particles and a wave along the lower edge.
    sea = Image.new('RGB', (WIDTH // 8, HEIGHT // 8))
    for j in range(sea.height):
        y = j / sea.height
        for i in range(sea.width):
            x = i / sea.width
            light = exp(-((x - .36) ** 2 * 5 + y * y * 6))
            haze = exp(-((x - .79) ** 2 * 20 + (y - .57) ** 2 * 12))
            beam = (max(0, sin(49 * (x + .29 * y))) ** 5
                    + .8 * max(0, sin(92 * (x + .31 * y))) ** 7) * light
            sea.putpixel((i, j), (int(6 + 2 * light + 6 * haze),
                                  int(21 + 36 * light + 19 * haze + 6 * beam),
                                  int(43 + 33 * light + 24 * haze + 6 * beam)))
    im = sea.resize((WIDTH, HEIGHT), Image.Resampling.BICUBIC)
    pen = ImageDraw.Draw(im, 'RGBA')
    rng = random.Random(66)
    for _ in range(1850):
        x, y = rng.randrange(WIDTH), rng.randrange(HEIGHT)
        r = rng.choice([1, 1, 1, 2, 3, 4])
        pen.ellipse((x-r, y-r, x+r, y+r), fill=(160, 231, 247, rng.randrange(12, 72)))
    for j in range(12):
        pen.line([(x, HEIGHT + 3 - j * 3 + 15 * sin(x / 232 + j * .095)
                   + 10 * sin(x / 478)) for x in range(0, WIDTH, 3)],
                 fill=(73, 180, 212, 55 - j * 3), width=2)
    with Image.open(plate) as layer:
        im.paste(layer, mask=layer.getchannel('A'))

    pen = ImageDraw.Draw(im)
    pen.text((89, 119), '大鱼吞噬进化', font=font(92, True), fill=ivory, anchor='lm')
    pen.line((698, 80, 698, 162), fill=aqua, width=3)
    pen.text((755, 96), '扶摇出海', font=font(46, True), fill=gold, anchor='lm')
    pen.text((757, 155), 'A   /   0 1   —   0 9', font=font(26), fill=aqua, anchor='lm')
    pen.text((3510, 123), '九阶体长对照   /   同比例俯视',
             font=font(39, True), fill=aqua, anchor='rm')
    pen.line((90, 233, 3510, 233), fill=rule, width=2)
    for y in (648, 1160):
        pen.line((90, y, 1770, y), fill=rule, width=2)
    pen.line((1820, 290, 1820, 2170), fill=rule, width=2)

    # The scale bar spans the full X extent of the ninth stage.
    start = LAYOUT[-1][0] - 8 * PPU
    pen.line((start, 1920, start + 16 * PPU, 1920), fill=rule, width=3)
    for n in range(17):
        x = start + n * PPU
        major = n % 4 == 0
        pen.line((x, 1920, x, 1892 if major else 1906), fill=aqua if major else rule, width=3)
        if major:
            pen.text((x, 1960), f'{n} ×' if n else '0', font=font(29), fill=aqua, anchor='mm')

    number_font, name_font, scale_font = font(43), font(47, True), font(32)
    for i, ((x, _, y), caption) in enumerate(zip(LAYOUT, labels)):
        number, name = caption.split()
        split = x + (pen.textlength(number, number_font) - pen.textlength(name, name_font)) / 2
        pen.text((split - 9, y), number, font=number_font, fill=gold, anchor='rm')
        pen.text((split + 9, y), name, font=name_font, fill=ivory, anchor='lm')
        pen.text((x, y + 54), f'{2 ** (i / 2):.2f} ×', font=scale_font, fill=aqua, anchor='mm')
    im.save(OUT / 'top-contact-sheet.png')


if __name__ == '__main__':
    if sys.argv[1:2] == ['--typeset']:
        typeset(sys.argv[2], sys.argv[3:])
    else:
        render_top()
