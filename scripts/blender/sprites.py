"""Pillow checks shared by the overhead stills and the loop proofs."""
from pathlib import Path
from PIL import Image
from stages import TOP_SIZE


def sprite(path, pack=False):
    with Image.open(path) as src:
        if src.mode != 'RGBA' or src.size != (TOP_SIZE, TOP_SIZE):
            raise ValueError(f'Expected {TOP_SIZE} px RGBA in {path}')
        mask = src.getchannel('A')
        x, y, r, b = mask.getbbox()
        margin = min(x, y, TOP_SIZE-r, TOP_SIZE-b)
        if margin < 20 or mask.getextrema() != (0, 255) or src.convert('L').getextrema()[1] < 180:
            raise ValueError(f'Bad exposure or clipped sprite in {path}')
        if pack:
            # Remove Cycles dither only where alpha is zero. Preserve every visible sample.
            src.paste((0, 0, 0, 0), mask=mask.point([255]+[0]*255))
            tmp = Path(path).with_suffix(".packing.png")
            src.save(tmp)
            tmp.replace(path)
        return src.copy(), margin


def body_bounds(src):
    """Half-coverage silhouette, avoiding the subpixel antialiasing fringe."""
    return src.getchannel('A').point([0]*128 + [255]*128).getbbox()
