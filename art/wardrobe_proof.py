"""Render the fitting-room's actual body and apparel cells on the same clock."""
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent
CLIENT = ROOT.parent / "apps" / "client" / "src"
IMAGES = CLIENT / "static" / "art"
TRACKS = json.loads((CLIENT / "domain" / "motion.json").read_text())
ITEMS = ["beret", "daisy", "star", "scarf", "bow", "knit"]


def paired_frames(pet, pose, item="scarf"):
    key = f"{pet}-{pose}"
    track = TRACKS[key]
    columns, rows = track["columns"], track["rows"]
    with Image.open(IMAGES / f"frames-{key}.png") as source, Image.open(IMAGES / f"worn-{key}.png") as clothes:
        block = ITEMS.index(item)
        unit = source.width // columns
        for i, duration in enumerate(track["frames"]):
            x, y = i % columns * unit, i // columns * unit
            body = source.crop((x, y, x + unit, y + unit)).convert("RGBA")
            u, v = x + block % 3 * columns * unit, y + block // 3 * rows * unit
            layer = clothes.crop((u, v, u + unit, v + unit)).convert("RGBA")
            yield body, Image.alpha_composite(body, layer), duration


def proof():
    try:
        font = ImageFont.truetype("msyh.ttc", 17)
    except OSError:
        font = ImageFont.load_default(size=17)
    sequence, timing = [], []
    for pose, title in [("idle", "待机"), ("ready", "起身"), ("walk", "行走"), ("settle", "停步"), ("eat", "进食")]:
        for bare, dressed, duration in paired_frames("shiba", pose):
            panel = Image.new("RGB", (432, 262), "#f2f4ec")
            draw = ImageDraw.Draw(panel)
            for x, label, image in [(12, "素体", bare), (228, "湖绿方巾", dressed)]:
                draw.text((x+96, 12), label, font=font, anchor="mt", fill="#304d40")
                image = image.resize((192, 192), Image.Resampling.NEAREST)
                panel.paste(image, (x, 32), image)
            draw.line((26, 212, 404, 212), fill="#d0d7c8")
            draw.text((216, 227), title, font=font, anchor="mt", fill="#486554")
            sequence.append(panel)
            timing.append(duration)
    sequence[0].save(ROOT / "wardrobe-proof.gif", save_all=True, append_images=sequence[1:],
                     duration=timing, loop=0, disposal=1)


if __name__ == "__main__":
    proof()
