"""Stage order and rest lengths in Blender units, shared by all render passes."""
from math import sqrt

STAGES = (
    ('tadpole', '蝌蚪', 1.0),
    ('frog', '青蛙', sqrt(2)),
    ('goldfish', '金鱼', 2.0),
    ('shark', '鲨鱼', 4.0),
    ('whale', '鲸鱼', 4*sqrt(2)),
    ('jiaolong', '蛟龙', 8.0),
    ('kun', '鲲', 8*sqrt(2)),
    ('peng', '鹏', 16*sqrt(2)),
)
IDS, NAMES, LENGTHS = zip(*STAGES)
