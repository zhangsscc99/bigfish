"""Stage order and rest lengths in Blender units, shared by all render passes."""
from math import floor, sqrt

KUN_LENGTH = 8*sqrt(2)
GROWTH_LIMIT = 1.3
PENG_LENGTH = floor(KUN_LENGTH * GROWTH_LIMIT * 100) / 100
# Common orthographic field for every overhead still and swim frame.
# Peng's widest flight pose spans 19.273 units at frame 07.
TOP_PPU = 100
TOP_SIZE = 2048
TOP_SPAN = TOP_SIZE / TOP_PPU

# Legacy framing for the side camera and the field guide ornaments only.
PENG_FRAME_SCALE = PENG_LENGTH / (2 * KUN_LENGTH)


def sprite_span(slug, extent):
    return extent * 1.11 / (PENG_FRAME_SCALE if slug == 'peng' else 1)

STAGES = (
    ('tadpole', '蝌蚪', 1.0),
    ('frog', '青蛙', sqrt(2)),
    ('goldfish', '金鱼', 2.0),
    ('shark', '鲨鱼', 4.0),
    ('whale', '鲸鱼', 4*sqrt(2)),
    ('kun', '鲲', KUN_LENGTH),
    ('peng', '鹏', PENG_LENGTH),
    ('shenlong', '神龙', PENG_LENGTH * GROWTH_LIMIT),
)
IDS, NAMES, LENGTHS = zip(*STAGES)

def render_radius(slug):
    """Half-width in pixels of the shaded region. Always expose the full wings."""
    if slug == 'peng':
        return TOP_SIZE // 2
    length = LENGTHS[IDS.index(slug)]
    return min(TOP_SIZE // 2, round((length * .62 + .5) * TOP_PPU))


for i in range(IDS.index('kun') + 1, len(STAGES)):
    if LENGTHS[i] > LENGTHS[i-1] * GROWTH_LIMIT:
        raise ValueError(f'{IDS[i]} exceeds the growth limit after {IDS[i-1]}')
