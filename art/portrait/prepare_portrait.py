"""Split a real TeleAPI Samoyed portrait into overlapping articulated layers."""

from pathlib import Path
import json

from PIL import Image, ImageChops, ImageDraw


ART = Path(__file__).resolve().parent
OUTPUT = ART.parent.parent / "apps" / "client" / "src" / "static" / "portrait"
OUTPUT.mkdir(parents=True, exist_ok=True)
source = Image.open(ART / "samoyed-front.png").convert("RGBA")
pixels = []
for red, green, blue, alpha in source.get_flattened_data():
    if min(red, blue) > 45 and min(red, blue) - green > 30:
        pixels.append((0, 0, 0, 0))
    else:
        pixels.append((red, green, blue, alpha))
source.putdata(pixels)
crop = (208, 118, 872, 930)
polygons = {
    "tail": [(650, 570), (735, 553), (829, 593), (869, 685), (858, 796), (803, 856), (703, 865), (659, 805), (652, 705)],
    "body": [(289, 484), (557, 474), (628, 530), (661, 620), (688, 708), (724, 825), (704, 907), (248, 922), (240, 829), (254, 695), (243, 588)],
    "head-open": [(215, 127), (621, 127), (648, 431), (621, 509), (585, 552), (528, 588), (433, 640), (333, 588), (267, 550), (221, 500)],
}
layers = {}
for name, points in polygons.items():
    mask = Image.new("L", source.size)
    ImageDraw.Draw(mask).polygon(points, fill=255)
    layer = source.copy()
    layer.putalpha(ImageChops.multiply(source.getchannel("A"), mask))
    layer = layer.crop(crop).resize((332, 406), Image.Resampling.NEAREST)
    layers[name] = layer

blink = layers["head-open"].copy()
draw = ImageDraw.Draw(blink)
# The blink is locally derived from this same generated face. Small fur-colored
# patches cover the original eyes, followed by a cocoa upper-eyelid curve.
for center_x, center_y in [(80, 97), (126, 97)]:
    texture = layers["head-open"].crop((center_x - 9, center_y - 24, center_x + 10, center_y - 4))
    blink.alpha_composite(texture, (center_x - 9, center_y - 9))
    draw.line(
        [(center_x - 7, center_y + 2), (center_x - 3, center_y + 5),
         (center_x + 3, center_y + 5), (center_x + 7, center_y + 2)],
        fill="#584021", width=2,
    )
layers["head-blink"] = blink

records = []
for name, layer in layers.items():
    layer = layer.quantize(colors=96).convert("RGBA")
    layer.save(OUTPUT / f"{name}.png", optimize=True)
    records.append({
        "file": f"apps/client/src/static/portrait/{name}.png",
        "size": list(layer.size),
        "bytes": (OUTPUT / f"{name}.png").stat().st_size,
        "bounds": list(layer.getbbox()),
    })
preview = Image.new("RGBA", (332, 406), "#f8f0db")
for name in ["tail", "body", "head-open"]:
    preview.alpha_composite(layers[name])
preview.save(ART / "portrait-composite.png")
assert all(record["bytes"] > 500 for record in records)
assert sum(record["bytes"] for record in records) < 250_000
(ART / "layers.json").write_text(json.dumps({
    "source": "art/portrait/samoyed-front.png",
    "source_size": list(source.size),
    "source_crop": list(crop),
    "generated_layers": "head, body, tail are cutout regions of the same generated full portrait",
    "blink": "locally derived eyelid overlay on the generated head",
    "registration": "all layers share the same 332x406 scene canvas",
    "records": records,
    "total_bytes": sum(record["bytes"] for record in records),
}, indent=2), encoding="utf-8")
print(json.dumps({"layers": len(records), "total_bytes": sum(record["bytes"] for record in records)}))
