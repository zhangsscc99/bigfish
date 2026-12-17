"""Keep Cycles lighting and denoising in the first seven cells identical to v5."""

# Exact v5 Peng root transforms in the two plate layouts (d97a578).
# The reference exposure contributes only the left column of each plate.
REFERENCE_LOCATION = {
    'side': (-0.907894135, 0, -4.04559612),
    'top': (0.192104340, -0.1, -3.84559608),
}


def expose_reference(view, plate):
    import bpy

    render = bpy.context.scene.render
    root = next(obj for obj in bpy.context.scene.objects
                if obj.type == 'EMPTY' and obj.name.endswith(' · peng'))
    location, scale, path = root.location.copy(), root.scale.copy(), render.filepath
    try:
        root.location = REFERENCE_LOCATION[view]
        root.scale = (2.00894475,) * 3
        render.filepath = str(plate.with_name('reference.png'))
        bpy.ops.render.render(write_still=True)
    finally:
        root.location, root.scale, render.filepath = location, scale, path
        bpy.context.view_layer.update()


def read_plate(plate, split):
    from pathlib import Path
    from PIL import Image

    with Image.open(plate) as src, Image.open(Path(plate).with_name('reference.png')) as ref:
        layer = src.convert('RGBA')
        layer.paste(ref.crop((0, 0, split, layer.height)), (0, 0))
        return layer
