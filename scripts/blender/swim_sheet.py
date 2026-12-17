"""Check a loop, then make a contact sheet and a constant-palette GIF."""
from pathlib import Path
from statistics import median
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFont, ImageStat

OUT = Path(__file__).resolve().parents[2] / 'assets/renders/anim'
TITLES = {'jiaolong': '07   蛟龙', 'shark': '05   鲨鱼', 'whale': '06   鲸鱼', 'kun': '08   鲲'}
OCEAN, JADE, GOLD = '#08213C', '#87DFD6', '#FFCF80'


def frame(path):
    with Image.open(path) as src:
        if src.mode != 'RGBA' or src.size != (1024, 1024):
            raise ValueError(f'Expected 1024 px RGBA in {path}')
        mask = src.getchannel('A')
        x, y, r, b = mask.getbbox()
        margin = min(x, y, 1024-r, 1024-b)
        if margin < 4 or mask.getextrema() != (0, 255) or max(src.convert('L').getextrema()) < 180:
            raise ValueError(f'Bad exposure or clipped sprite in {path}')
        tile = Image.new('RGB', src.size, OCEAN)
        tile.paste(src, mask=mask)
        return tile, margin, max(512-y, b-512)


def difference(a, b):
    return sum(ImageStat.Stat(ImageChops.difference(a, b)).mean) / 3


def proof(slug, count, fps, check):
    stem = OUT / (slug + '-swim')
    tiles, margins, heights = zip(*(frame(f'{stem}-{i+1:02}.png') for i in range(count)))
    steps = [difference(a, b) for a, b in zip(tiles, tiles[1:]+tiles[:1])]
    closure = difference(tiles[0], frame(check)[0])
    print(f'{slug}: margin {min(margins)} px, 2pi error {closure:.6f}, '
          f'wrap {steps[-1]:.3f}, adjacent {min(steps[:-1]):.3f} .. {max(steps[:-1]):.3f}, '
          f'median {median(steps):.3f}', flush=True)
    if closure > .1 or min(steps) < .05 or steps[-1] > max(steps[:-1])*1.15:
        raise ValueError(f'Check loop for {slug}')

    # Take the same vertical crop for the entire proof. Keep source PNGs square.
    half = min(512, (max(heights)+55)//8*8)
    views = [im.crop((0, 512-half, 1024, 512+half)) for im in tiles]
    w, h = 448, round(half*448/512)
    height = h + 62
    sheet = Image.new('RGB', (6*w+106, 164+height*((count+5)//6)), OCEAN)
    pen = ImageDraw.Draw(sheet)
    def font(size, face='Avenir Next', index=2):
        return ImageFont.truetype(f'/System/Library/Fonts/{face}.ttc', size, index=index)
    pen.text((77, 72), TITLES[slug]+'    ·    俯视游动', fill='#FFF5D9',
             font=font(58, 'Supplemental/Songti', 0), anchor='lm')
    pen.text((sheet.width-77, 72), f'{count} FRAMES     /     {fps} FPS     /     {count/fps:.2f} S'
             '     /     1024 × 1024', fill=JADE, font=font(33), anchor='rm')
    pen.line((76, 136, sheet.width-76, 136), fill=GOLD, width=2)
    previews = []
    for i, view in enumerate(views):
        x, y = 53+i%6*w, 156+i//6*height
        sheet.paste(view.resize((w, h), Image.Resampling.LANCZOS), (x, y))
        pen.text((x+w//2, y+h+14), f'{i+1:02}', fill=GOLD, font=font(26), anchor='mm')
        pen.line((x+23, y+h+40, x+w-23, y+h+40), fill='#21425C', width=2)
        previews.append(view.resize((640, round(half*1.25)), Image.Resampling.LANCZOS))
    sheet.save(f'{stem}-sheet.png')
    palette = sheet.resize((1350, 1050)).quantize(256)
    gif = [im.quantize(palette=palette, dither=Image.Dither.NONE) for im in previews]
    gif[0].save(f'{stem}-preview.gif', save_all=True, append_images=gif[1:],
                loop=0, duration=1000//fps, optimize=False, disposal=1)


if __name__ == '__main__':
    proof(sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4])
