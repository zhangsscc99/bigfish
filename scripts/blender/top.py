"""Render the saved eight-stage scene from +Z. Never save the in-memory layout."""
import os
from pathlib import Path
import subprocess
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from stages import STAGES, LENGTHS, PENG_FRAME_SCALE, TOP_PPU as PPU, TOP_SIZE, TOP_SPAN

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'assets/renders'
WIDTH, HEIGHT = 5960, 2820
# Centre of each specimen and caption baseline in image coordinates.
LAYOUT = [
    (254, 520, 760), (674, 520, 760), (1120, 520, 760), (1680, 520, 760),
    (1030, 1110, 1405), (1030, 2070, 2670),
    (2900, 1420, 2560), (4800, 1420, 2560),
]


def configure_camera():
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


def align_sprite(center, slug):
    # Align the edges of the odd 1911 px span to pixel boundaries.
    # Use the identical half-pixel alignment for all frames.
    if slug == 'shenlong':
        center.x += .5 / PPU
    return center


def render_top():
    import bpy
    from mathutils import Vector

    configure_camera()
    scene = bpy.context.scene
    camera = scene.camera

    def expose(path, center, span, width, height):
        camera.location = center + Vector((0, 0, 68))
        camera.data.ortho_scale = span
        scene.render.resolution_x = width
        scene.render.resolution_y = height
        scene.render.filepath = str(path)
        bpy.ops.render.render(write_still=True)

    OUT.mkdir(parents=True, exist_ok=True)
    groups = sorted(scene.collection.children, key=lambda c: c.name)
    expected = [f'{i:02d} {name} · {slug}' for i, (slug, name, _) in enumerate(STAGES, 1)]
    if [g.name for g in groups] != expected or len(groups) != len(LAYOUT):
        raise ValueError('Unexpected stage list in bigfish-assets.blend')
    for group in groups:
        group.hide_render = True
        root = next(obj for obj in group.objects if obj.type == 'EMPTY')
        root.location = root['top_origin']
    bpy.context.view_layer.update()

    labels = []
    for i, (group, (x, y, label_y)) in enumerate(zip(groups, LAYOUT), 1):
        caption, slug = group.name.split(' · ')
        labels.append(caption)
        points = [obj.matrix_world @ v.co for obj in group.objects
                  if obj.type == 'MESH' for v in obj.data.vertices]
        low = Vector([min(axis) for axis in zip(*points)])
        high = Vector([max(axis) for axis in zip(*points)])
        center = align_sprite((low + high) / 2, slug)
        length = high.x - low.x
        if abs(length - LENGTHS[i - 1]) > .0001:
            raise ValueError(f'Unexpected body length for {caption}')
        half_w, half_h = length * PPU / 2, (high.y - low.y) * PPU / 2
        if min(x-half_w, WIDTH-x-half_w, y-half_h-257, label_y-45-y-half_h) < 20:
            raise ValueError(f'Insufficient clearance for {caption}')
        group.hide_render = False
        expose(OUT / f'top-{i:02d}-{slug}.png', center,
               TOP_SPAN, TOP_SIZE, TOP_SIZE)
        group.hide_render = True

    subprocess.run([os.environ.get('FISH_PYTHON', '/usr/bin/python3'),
                    __file__, '--typeset', *labels], check=True)


def typeset(labels):
    """Deep water, engraved currents and the two scales of the field guide."""
    from math import cos, exp, pi, sin
    from random import Random
    from PIL import Image, ImageDraw, ImageFilter, ImageFont
    from sprites import sprite, body_bounds

    gold, jade, ivory = '#FFD389', '#8CDED8', '#FFF6DE'

    def font(size, face='Avenir Next', index=2):
        return ImageFont.truetype(f'/System/Library/Fonts/{face}.ttc', size, index=index)

    def song(size):
        return font(size, 'Supplemental/Songti', 0)

    def star(draw, x, y, r, color):
        draw.polygon([(x+cos(a*pi/4)*r*(.26 if a%2 else 1),
                       y+sin(a*pi/4)*r*(.26 if a%2 else 1)) for a in range(8)], fill=color)

    def water(w, h, overview):
        small = Image.new('RGB', (w//7, h//7))
        for j in range(small.height):
            y = j / small.height
            for i in range(small.width):
                x = i / small.width
                light = exp(-6*(x-.16)**2 - 11*(y+.08)**2)
                tide = exp(-17*(x-.24)**2 - 16*(y-.74)**2)
                sun = exp(-24*(x-.76)**2 - 12*(y-.5)**2)
                ray = light*(max(0,sin(63*x+23*y))**4 + .54*max(0,sin(97*x+39*y))**3)
                small.putpixel((i,j), (int(4+2*light+4*tide+23*sun),
                                       int(17+45*light+25*tide+18*sun+6*ray),
                                       int(39+43*light+39*tide+29*sun+7*ray)))
        im = small.resize((w,h), Image.Resampling.BICUBIC)
        pen = ImageDraw.Draw(im, 'RGBA')
        rng = Random(37)
        for _ in range(w*h//5800):
            x, y = rng.randrange(w), rng.randrange(h)
            r = rng.choice((1,1,2,2,3))
            pen.ellipse((x-r,y-r,x+r,y+r), fill=(134,218,228,rng.randrange(14,84)))
        # Drifting lines subtly frame the lower corners without crossing labels.
        for direction in (1,-1):
            for j in range(38):
                pts=[]
                for i in range(420):
                    t=i/419
                    x=1200*t
                    y=h+87-471*(1-t)**2 + (j-17)*(4+5*sin(t*6+.8)) + 114*sin(7*t+j*.019)
                    pts.append((x if direction==1 else w-x,y))
                pen.line(pts,fill=(55,180,214,66 if j%6==0 else 32),width=2)
        if overview:
            radii = (round(1100 * PENG_FRAME_SCALE), 875)
            for (x,y,_),r,color in zip(LAYOUT[-2:],radii,[(109,221,228),(255,202,134)]):
                for radius,alpha in [(r,55),(r+21,29),(.74*r,26)]:
                    pen.ellipse((x-radius,y-radius,x+radius,y+radius),outline=(*color,alpha),width=2)
                for i in range(120):
                    theta=i*pi/60
                    def radial(dist):
                        return x+cos(theta)*dist,y+sin(theta)*dist
                    pen.line([radial(r+5),radial(r+(37 if i%5==0 else 14))],fill=(*color,67),width=2)
                    if i%15==0:
                        star(pen,*radial(r),14,(*color,177))
                for _ in range(26):
                    theta=rng.random()*2*pi
                    d=rng.uniform(.59,1.14)*r
                    star(pen,x+d*cos(theta),y+d*sin(theta),rng.randrange(4,11),(*color,124))
        return im

    def header(im, overview):
        w=im.width
        pen=ImageDraw.Draw(im,'RGBA')
        # Sun over a wave, drawn at the same weight as the caption ornaments.
        pen.arc((94,80,213,199),180,360,fill=gold,width=5)
        pen.arc((116,102,191,177),180,360,fill=gold,width=3)
        for j in range(4):
            pen.line([(86+i,152+j*12+6*sin(i/20+j*.35)) for i in range(136)],fill=jade,width=3)
        pen.text((262,132),'大鱼吞噬进化',font=song(109),fill=ivory,anchor='lm')
        pen.line((970,93,970,181),fill=(251,219,153,153),width=2)
        pen.text((1024,137),'扶 摇 出 海',font=song(56),fill=gold,anchor='lm')
        pen.text((w-100,132),'八阶图鉴   ·   同比例俯视' if overview else '俯视细览   ·   每组两阶同尺度',
                 font=song(52),fill=ivory,anchor='rm')
        if overview:
            # Four units on this ruler match the shark's full length.
            x=w-1260
            for j in range(5):
                xx=x+j*PPU
                pen.line((xx,155,xx,134 if j%2==0 else 142),fill=jade,width=3)
                if j%2==0:
                    pen.text((xx,109),str(j)+'×' if j else '0',font=font(29),fill=jade,anchor='mm')
            pen.line((x,155,x+PPU*4,155),fill=jade,width=3)
        pen.line((94,257,w-94,257),fill=(255,218,146,101),width=2)
        for x in [94,w-94]:
            star(pen,x,257,12,gold)

    def label(im,x,y,i,hero=False):
        number,name=labels[i].split()
        pen=ImageDraw.Draw(im,'RGBA')
        nf,cf=font(46 if hero else 40),song(66 if hero else 55)
        split=x+(pen.textlength(number,nf)-pen.textlength(name,cf))/2
        pen.text((split-12,y),number,font=nf,fill=gold,anchor='rm')
        pen.text((split+10,y-3),name,font=cf,fill=ivory,anchor='lm')
        pen.text((x,y+64),f'{LENGTHS[i]:.2f} ×',font=font(37),fill=jade,anchor='mm')
        if hero:
            for s in (-1,1):
                pen.line((x+s*128,y,x+s*285,y),fill=(255,215,154,102),width=2)
                star(pen,x+s*128,y,10,gold)

    def place(im,layer,x=0,y=0):
        mask=layer.getchannel('A')
        shadow=mask.filter(ImageFilter.GaussianBlur(19)).point(lambda v: v*.54)
        im.paste((0,6,22),(x,y+19,x+layer.width,y+layer.height+19),shadow)
        im.paste(layer,(x,y),mask)

    im=water(WIDTH,HEIGHT,True)
    header(im,True)
    # Compose the actual full-resolution sprites at 1:1, preserving every contour.
    for i, (x, y, _) in enumerate(LAYOUT):
        with sprite(OUT / f'top-{i+1:02d}-{STAGES[i][0]}.png', pack=True)[0] as src:
            place(im, src, x-TOP_SIZE//2, y-TOP_SIZE//2)
    pen=ImageDraw.Draw(im,'RGBA')
    for y in (840,1510):
        pen.line((94,y,1966,y), fill=(132,223,221,50), width=2)
        star(pen,1030,y,10,(155,223,217,162))
    for i,(x,_,y) in enumerate(LAYOUT):
        label(im,x,y,i,i>=6)
    im.save(OUT/'top-contact-sheet.png')

    # A separate eight-up proof keeps the small stages easy to inspect.
    im=water(3960,1995,False)
    header(im,False)
    pen = ImageDraw.Draw(im, 'RGBA')
    pen.line((1980, 306, 1980, 1900), fill=(132,223,221,75), width=2)
    pen.line((94, 1100, 3866, 1100), fill=(132,223,221,75), width=2)
    # Magnify adjacent pairs together. The last pair keeps its 1.30 ratio.
    for i in range(len(labels)):
        path = OUT / f'top-{i+1:02d}-{STAGES[i][0]}.png'
        x,y=540+960*(i%4),600+835*(i//4)
        with sprite(path)[0] as src:
            left, _, right, _ = body_bounds(src)
            print(f'{path.name}: {right-left} px', flush=True)
            if abs(right-left - LENGTHS[i]*PPU) > 2:
                raise ValueError(f'Unexpected projected length for {path}')
            tile=src.crop(src.getchannel('A').getbbox())
            scale = (4, 1.9, .52, .30)[i//2]
            tile = tile.resize(tuple(round(d*scale) for d in tile.size), Image.Resampling.LANCZOS)
            place(im,tile,x-tile.width//2,y-tile.height//2)
        label(im,x,y+360,i)
    im.save(OUT/'top-detail-sheet.png')

    # Twofold enlargements in the same orientation as the overhead sprite.
    # Keep the shoulder or hip in view to show how each limb joins the body.
    with Image.open(OUT/'top-08-shenlong.png') as dragon:
        sheet = Image.new('RGB', (1728,1728), '#061629')
        for i,(x,y) in enumerate([(420,650),(795,560),(228,1064),(927,1070)]):
            tile = dragon.crop((x,y,x+416,y+416))
            panel = Image.new('RGB', tile.size, '#17334A')
            panel.paste(tile, mask=tile.getchannel('A'))
            sheet.paste(panel.resize((832,832), Image.Resampling.LANCZOS),
                        (24+i%2*848,24+i//2*848))
        sheet.save(OUT/'shenlong-claws.png')


if __name__ == '__main__':
    if sys.argv[1:2] == ['--typeset']:
        typeset(sys.argv[2:])
    else:
        render_top()
