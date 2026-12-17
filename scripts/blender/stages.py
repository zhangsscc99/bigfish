"""Stage order and rest lengths in Blender units, shared by all render passes."""
from math import floor, sqrt

KUN_LENGTH = 8*sqrt(2)
GROWTH_LIMIT = 1.3
PENG_LENGTH = floor(KUN_LENGTH * GROWTH_LIMIT * 100) / 100
# Keep the v5 camera field on the 1024 px canvas as the model shrinks.
PENG_FRAME_SCALE = PENG_LENGTH / (2 * KUN_LENGTH)


def sprite_span(slug, extent):
    return extent * 1.11 / (PENG_FRAME_SCALE if slug == 'peng' else 1)

STAGES = (
    ('tadpole', '蝌蚪', 1.0),
    ('frog', '青蛙', sqrt(2)),
    ('goldfish', '金鱼', 2.0),
    ('shark', '鲨鱼', 4.0),
    ('whale', '鲸鱼', 4*sqrt(2)),
    ('jiaolong', '蛟龙', 8.0),
    ('kun', '鲲', KUN_LENGTH),
    ('peng', '鹏', PENG_LENGTH),
)
IDS, NAMES, LENGTHS = zip(*STAGES)

for i in range(IDS.index('kun') + 1, len(STAGES)):
    if LENGTHS[i] > LENGTHS[i-1] * GROWTH_LIMIT:
        raise ValueError(f'{IDS[i]} exceeds the growth limit after {IDS[i-1]}')
