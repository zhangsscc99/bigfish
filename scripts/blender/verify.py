"""Audit the exported art without repacking it. Optional Git base for unchanged stages."""
import argparse
from pathlib import Path
import re
import subprocess
import sys

from PIL import Image

sys.dont_write_bytecode = True
from sprites import sprite, body_bounds
from stages import STAGES, TOP_PPU

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'assets/renders'
ANIM = OUT / 'anim'


def check_baseline(base, paths):
    # Resolve the former stage numbers by slug, not by the current ordinal.
    entries = subprocess.check_output(
        ['git', 'ls-tree', '-r', base, '--', 'assets/renders'], cwd=ROOT, text=True)
    blobs = {}
    for line in entries.splitlines():
        metadata, path = line.split('\t')
        name = re.sub(r'^(stage|top)-[0-9]{2}-', r'\1-', Path(path).name)
        blobs[name] = metadata.split()[-1]
    hashes = subprocess.check_output(
        ['git', 'hash-object', '--stdin-paths'], cwd=ROOT, text=True,
        input=''.join(str(p.relative_to(ROOT))+'\n' for p in paths)).splitlines()
    if len(hashes) != len(paths):
        raise ValueError('Incomplete Git object list')
    for path, digest in zip(paths, hashes):
        name = re.sub(r'^(stage|top)-[0-9]{2}-', r'\1-', path.name)
        if digest != blobs[name]:
            raise ValueError(f'Changed from {base}: {path}')
    print(f'{len(paths)} identical blobs vs {base}')


def inspect_gif(path, size):
    with Image.open(path) as im:
        if im.n_frames != 36 or im.size != size or im.info.get('loop') != 0:
            raise ValueError(f'Unexpected preview format: {path}')
        for i in range(36):
            im.seek(i)
            if im.info['duration'] != 50:
                raise ValueError(f'Unexpected duration at {path}, frame {i+1}')


def inspect(base):
    originals = []
    expected = set()
    for i, (slug, _, length) in enumerate(STAGES, 1):
        still = OUT / f'top-{i:02}-{slug}.png'
        side = OUT / f'stage-{i:02}-{slug}.png'
        frames = [ANIM / f'{slug}-swim-{n:02}.png' for n in range(1, 37)]
        preview = ANIM / f'{slug}-swim-preview.gif'
        expected.update(frames)
        if i <= 7:
            originals.extend([still, side, *frames, preview, ANIM / f'{slug}-swim-sheet.png'])
        with Image.open(side) as im:
            if im.mode != 'RGBA' or im.size != (1024, 1024):
                raise ValueError(side)
            if slug == 'shenlong':
                left, top, right, bottom = im.getchannel('A').getbbox()
                if min(left, top, im.width-right, im.height-bottom) < 20:
                    raise ValueError(f'Clipped side view: {side}')
        inspect_gif(preview, (640, 640))
        with Image.open(ANIM / f'{slug}-swim-sheet.png') as sheet:
            if sheet.size != (2794, 3224):
                raise ValueError(slug)
        widths, margins = [], []
        for path in [still, *frames]:
            im, margin = sprite(path)
            x, y, r, b = body_bounds(im)
            if slug == 'shenlong':
                if r-x <= b-y:
                    raise ValueError(f'Expected a horizontal pose: {path}')
                if path == still and r-x != round(length*TOP_PPU):
                    raise ValueError(f'Unexpected Shenlong span: {r-x} px')
            widths.append(r-x)
            margins.append(margin)
        if abs(widths[0]-length*TOP_PPU) > 2:
            raise ValueError(still)
        print(f'{i:02} {slug}: {length:.2f}x, still {widths[0]}, frames '
              f'{min(widths[1:])}–{max(widths[1:])}, #28 {widths[28]}, '
              f'margins {margins[0]}/{min(margins[1:])} px', flush=True)
    if set(ANIM.glob('*-swim-??.png')) != expected:
        raise ValueError('Unexpected animation frame set')
    inspect_gif(ANIM / 'anim-preview.gif', (1280, 1440))
    if base:
        check_baseline(base, originals)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--base', help='Git baseline for the first seven stages')
    inspect(parser.parse_args().base)
