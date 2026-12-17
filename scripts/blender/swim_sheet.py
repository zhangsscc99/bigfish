"""Check a loop, then make a contact sheet and a constant-palette GIF."""
from pathlib import Path
from statistics import median
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFont, ImageStat

OUT = Path(__file__).resolve().parents[2] / 'assets/renders/anim'
sys.dont_write_bytecode = True
from stages import IDS, NAMES, LENGTHS, TOP_SIZE, TOP_PPU, render_radius
from sprites import sprite, body_bounds

TITLES = {s: f'{i:02}   {name}' for i, (s, name) in enumerate(zip(IDS, NAMES), 1)}
OCEAN, JADE, GOLD = '#08213C', '#87DFD6', '#FFCF80'


def frame(path, pack=False):
    src, margin = sprite(path, pack)
    tile = Image.new('RGB', src.size, OCEAN)
    tile.paste(src, mask=src.getchannel('A'))
    return tile, margin


def difference(a, b):
    return sum(ImageStat.Stat(ImageChops.difference(a, b)).mean) / 3


def proof(slug, count, fps, check):
    stem = OUT / (slug + '-swim')
    tiles, margins = zip(*(frame(f'{stem}-{i+1:02}.png', pack=True) for i in range(count)))
    # A transparent outer canvas can hide a clipped internal render border.
    if min(margins) - (TOP_SIZE // 2 - render_radius(slug)) < 20:
        raise ValueError(f'Not enough room inside the render region for {slug}')
    steps = [difference(a, b) for a, b in zip(tiles, tiles[1:]+tiles[:1])]
    closure = difference(tiles[0], frame(check)[0])
    print(f'{slug}: margin {min(margins)} px, 2pi error {closure:.6f}, '
          f'wrap {steps[-1]:.3f}, adjacent {min(steps[:-1]):.3f} .. {max(steps[:-1]):.3f}, '
          f'median {median(steps):.3f}', flush=True)
    # Normalize the motion floor for the extra transparent area at early stages.
    occupied = (LENGTHS[IDS.index(slug)] * TOP_PPU / TOP_SIZE) ** 2
    if closure > .001179 or min(steps) < .05 * occupied or steps[-1] > max(steps[:-1])*1.15:
        raise ValueError(f'Check loop for {slug}')

    w = h = 448
    height = h + 62
    sheet = Image.new('RGB', (6*w+106, 164+height*((count+5)//6)), OCEAN)
    pen = ImageDraw.Draw(sheet)
    pen.text((77, 72), TITLES[slug]+('    ·    俯视飞行' if slug == 'peng' else '    ·    俯视游动'), fill='#FFF5D9',
             font=song(58), anchor='lm')
    pen.text((sheet.width-77, 72), f'{count} FRAMES     /     {fps} FPS     /     {count/fps:.2f} S'
             f'     /     {TOP_SIZE} × {TOP_SIZE}', fill=JADE, font=digits(33), anchor='rm')
    pen.line((76, 136, sheet.width-76, 136), fill=GOLD, width=2)
    previews = []
    for i, view in enumerate(tiles):
        x, y = 53+i%6*w, 156+i//6*height
        sheet.paste(view.resize((w, h), Image.Resampling.LANCZOS), (x, y))
        pen.text((x+w//2, y+h+14), f'{i+1:02}', fill=GOLD, font=digits(26), anchor='mm')
        pen.line((x+23, y+h+40, x+w-23, y+h+40), fill='#21425C', width=2)
        previews.append(view.resize((640, 640), Image.Resampling.LANCZOS))
    sheet.save(f'{stem}-sheet.png')
    # Keep the small swimmers represented in their own preview palettes.
    sample = Image.new('RGB', (960, 960), OCEAN)
    for i, view in enumerate(previews):
        box = ImageChops.difference(view, Image.new('RGB', view.size, OCEAN)).getbbox()
        sample.paste(view.crop(box).resize((160, 160)), (i%6*160, i//6*160))
    palette = sample.quantize(256)
    gif = [im.quantize(palette=palette, dither=Image.Dither.NONE) for im in previews]
    gif[0].save(f'{stem}-preview.gif', save_all=True, append_images=gif[1:],
                loop=0, duration=1000//fps, optimize=False, disposal=1)


def song(size):
    return ImageFont.truetype('/System/Library/Fonts/Supplemental/Songti.ttc', size)


def digits(size):
    return ImageFont.truetype('/System/Library/Fonts/Avenir Next.ttc', size, index=2)


def place(canvas, src, cx, cy, side):
    """The same square and center for every stage, even when wings fold."""
    tile = src.resize((side, side), Image.Resampling.LANCZOS)
    canvas.paste(tile, (cx-side//2, cy-side//2), tile)


def dimension(pen, left, right, y, color):
    pen.line((left, y, right, y), fill=color, width=2)
    for x in (left, right):
        pen.line((x, y-10, x, y+10), fill=color, width=3)


def combined_preview():
    """One camera scale across three rows, with Kun and Peng on the same baseline."""
    side = 704
    base = Image.new('RGB', (1280, 1320), OCEAN)
    pen = ImageDraw.Draw(base)
    pen.text((48, 56), '扶摇出海    ·    八阶同尺度', fill='#FFF5D9', font=song(46), anchor='lm')
    pen.text((1232, 56), '36 FRAMES    /    20 FPS    /    1.80 S', fill=JADE,
             font=digits(25), anchor='rm')
    pen.line((48, 105, 1232, 105), fill=GOLD, width=2)
    for y in (302, 558):
        pen.line((48, y, 1232, y), fill='#23506A', width=2)
    places = [(x, 180, 257) for x in (160, 480, 800, 1120)]
    places += [(320, 402, 513), (960, 402, 513), (320, 902, 1268), (960, 902, 1268)]
    for i, (slug, (x, _, baseline)) in enumerate(zip(IDS, places)):
        pen.text((x-5, baseline), TITLES[slug], fill='#FFF5D9', font=song(32), anchor='rm')
        pen.text((x+18, baseline), f'{LENGTHS[i]:.2f}×', fill=JADE if i < 7 else GOLD,
                 font=digits(26), anchor='lm')
    pen.text((640, 1268), '1.30×', fill=GOLD, font=digits(35), anchor='mm')
    pen.line((488, 1268, 558, 1268), fill=JADE, width=2)
    pen.line((722, 1268, 792, 1268), fill=GOLD, width=2)
    pen.polygon([(792, 1268), (780, 1261), (780, 1275)], fill=GOLD)
    frames = []
    for index in range(1, 37):
        canvas = base.copy()
        for slug, (x, y, _) in zip(IDS, places):
            with Image.open(OUT / f'{slug}-swim-{index:02}.png') as src:
                place(canvas, src, x, y, side)
        frames.append(canvas)
    # One palette across all phases prevents color shimmer.
    sample = Image.new('RGB', (1280, 1320))
    for i in range(16):
        sample.paste(frames[i*len(frames)//16].resize((320, 330)), (i%4*320, i//4*330))
    palette = sample.quantize(256)
    gif = [im.quantize(palette=palette, dither=Image.Dither.NONE) for im in frames]
    gif[0].save(OUT / 'anim-preview.gif', save_all=True, append_images=gif[1:],
                loop=0, duration=50, optimize=False, disposal=1)


def check_lengths():
    """Check all phases, including the opposing sweep of the two Kun tail lobes."""
    spans, lengths, ratios = [], [], []
    for i in range(1, 37):
        kun, _ = sprite(OUT / f'kun-swim-{i:02}.png')
        peng, _ = sprite(OUT / f'peng-swim-{i:02}.png')
        x, _, r, _ = body_bounds(peng)
        beak_to_tail = r-x
        x, _, nose, _ = body_bounds(kun)
        # In the locked top view the two tail tips stay on opposite sides of Y=0.
        # Record both the outer silhouette and the axial distance to their midpoint.
        mid = TOP_SIZE // 2
        tips = [body_bounds(kun.crop((0, y, mid, y+mid)))[0] for y in (0, mid)]
        axial = nose - sum(tips)/2
        spans.append(nose-x)
        lengths.append(axial)
        ratios.append(beak_to_tail / axial)
        if abs(ratios[-1]/1.30 - 1) > .01:
            raise ValueError(f'Unexpected axial length ratio at frame {i}')
    print(f'Kun width {min(spans)}–{max(spans)}, axial {min(lengths)}–{max(lengths)} px, '
          f'Peng/Kun axial {min(ratios):.6f}–{max(ratios):.6f}', flush=True)


def compare():
    """Measure the rest pose and the same phase of both loops on their original canvases."""
    im = Image.new('RGB', (1800, 2140), OCEAN)
    pen = ImageDraw.Draw(im)
    ivory = '#FFF5D9'
    pen.text((76, 86), '鲲与鹏    ·    同尺度体长对照', font=song(68), fill=ivory, anchor='lm')
    pen.text((1724, 84), '1.30×', font=digits(90), fill=GOLD, anchor='rm')
    pen.line((76, 162, 1724, 162), fill=GOLD, width=3)
    pen.text((900, 223), '正俯视   /   静帧', font=song(40), fill=ivory, anchor='mm')
    pen.text((900, 1450), '同步动画   /   第 28 帧', font=song(40), fill=ivory, anchor='mm')
    for y, gap in ((224, 190), (1452, 245)):
        for x1, x2 in ((76, 900-gap), (900+gap, 1724)):
            pen.line((x1, y, x2, y), fill='#335570', width=2)
    for key, cy, rule in ((None, 755, 1260), (28, 1746, 2028)):
        widths = []
        for i, cx, color in ((6, 460, JADE), (7, 1340, GOLD)):
            slug = IDS[i]
            path = (OUT / f'{slug}-swim-{key:02}.png' if key else
                    OUT.parent / f'top-{i+1:02}-{slug}.png')
            src, margin = sprite(path)
            x, _, r, _ = body_bounds(src)
            widths.append(r-x)
            print(f'{path.name}: {r-x} px, margin {margin} px', flush=True)
            # Both rows are half-size. Labels always refer to source pixels.
            place(im, src, cx, cy, TOP_SIZE//2)
            dimension(pen, cx+(x-TOP_SIZE//2)/2, cx+(r-TOP_SIZE//2)/2, rule, color)
            pen.text((cx-31, rule+53), TITLES[slug], font=song(45), fill=ivory, anchor='rm')
            pen.text((cx, rule+53), f'{r-x} px', font=digits(44), fill=color, anchor='lm')
        ratio = widths[1]/widths[0]
        print(f'Peng/Kun = {ratio:.6f}', flush=True)
        if abs(ratio / 1.30 - 1) > .01:
            raise ValueError('Overhead Peng/Kun ratio out of range')
    im.save(OUT.parent / 'top-scale-compare.png')


def overview():
    # One representative phase per stage. All thumbnails retain their square framing.
    keys = (6, 15, 9, 19, 9, 5, 10, 10)
    cell = 384
    plate = Image.new('RGB', (len(IDS)*cell+96, 572), OCEAN)
    pen = ImageDraw.Draw(plate)
    pen.text((68, 64), '扶摇出海    ·    八阶同尺度', fill='#FFF5D9', font=song(52), anchor='lm')
    pen.text((plate.width-68, 64), f'36 FRAMES     /     20 FPS     /     1.80 S     /     {TOP_SIZE} × {TOP_SIZE}',
             fill=JADE, font=digits(29), anchor='rm')
    pen.line((68, 112, plate.width-68, 112), fill=GOLD, width=2)
    for i, (slug, key) in enumerate(zip(IDS, keys)):
        x = 48+i*cell
        tile = frame(OUT / f'{slug}-swim-{key:02}.png')[0]
        plate.paste(tile.resize((cell, cell), Image.Resampling.LANCZOS), (x, 115))
        pen.text((x+cell//2, 523), TITLES[slug], fill='#FFF5D9', font=song(39), anchor='mm')
        if i:
            pen.line((x, 165, x, 474), fill='#21425C', width=2)
    plate.save(OUT / 'anim-contact-sheet.png')


if __name__ == '__main__':
    if sys.argv[1:] == ['--overview']:
        check_lengths()
        compare()
        overview()
        combined_preview()
    else:
        proof(sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4])
