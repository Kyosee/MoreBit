"""Read-only source inspection for the movement cleanup repair."""

from pathlib import Path
import runpy
from PIL import Image, ImageDraw

ART = Path(__file__).resolve().parent
helpers = runpy.run_path(str(ART / "prepare_assets.py"))
review = ART / "movement-repair"
review.mkdir(exist_ok=True)
for stem, rows, index in [
    ("cat-patrol-16", 4, 6),
    ("cat-ready-clean-8", 2, 7),
    ("cat-happy-16", 4, 0),
    ("cat-run-16", 4, 0),
]:
    source = Image.open(ART / "source" / f"{stem}.png")
    cell = helpers["sprite_cell"](source, index % 4, index // 4, ranges=helpers["row_ranges"](source, rows))
    bounds = cell.getbbox()
    crop = cell.crop(bounds)
    crop.save(review / f"{stem}-{index}-raw.png")
    backdrop = Image.new("RGBA", crop.size, "#f5eddf")
    backdrop.alpha_composite(crop)
    backdrop = backdrop.resize((crop.width * 3, crop.height * 3), Image.Resampling.NEAREST)
    draw = ImageDraw.Draw(backdrop)
    for x in range(0, crop.width, 20):
        draw.line((x * 3, 0, x * 3, backdrop.height), fill="#8294c080")
        draw.text((x * 3 + 2, 2), str(x), fill="#17385c")
    for y in range(0, crop.height, 20):
        draw.line((0, y * 3, backdrop.width, y * 3), fill="#8294c080")
        draw.text((2, y * 3 + 2), str(y), fill="#17385c")
    backdrop.save(review / f"{stem}-{index}-grid.png")
    if stem in {"cat-patrol-16", "cat-run-16"}:
        adjusted = helpers["cat_side_proportions"](cell)
        comparison = Image.new("RGBA", (max(crop.width, adjusted.width) * 2, max(crop.height, adjusted.height)), "#f5eddf")
        comparison.alpha_composite(crop)
        comparison.alpha_composite(adjusted, (comparison.width // 2, 0))
        comparison.resize((comparison.width * 3, comparison.height * 3), Image.Resampling.NEAREST).save(review / f"{stem}-{index}-proportions.png")
    print({"source": stem, "frame": index, "cell": cell.size, "bounds": bounds, "visible": crop.size})
