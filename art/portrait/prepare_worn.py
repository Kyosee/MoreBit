"""Fit generated cloth pixels to the Samoyed portrait with fur occlusion."""

from pathlib import Path
import json
import runpy

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps


ART = Path(__file__).resolve().parent
ROOT_ART = ART.parent
OUTPUT = ROOT_ART.parent / "apps" / "client" / "src" / "static" / "portrait"
helpers = runpy.run_path(str(ROOT_ART / "prepare_assets.py"))
canvas_size = (332, 406)
head = Image.open(OUTPUT / "head-open.png").convert("RGBA")
body = Image.open(OUTPUT / "body.png").convert("RGBA")
tail = Image.open(OUTPUT / "tail.png").convert("RGBA")
wardrobe = Image.open(ROOT_ART / "source" / "wardrobe.png").convert("RGBA")
wardrobe = helpers["remove_magenta"](wardrobe)
cloth_source = Image.open(ROOT_ART / "source" / "cat-ready-8.png")
cloth = cloth_source.crop((315, 280, 456, 348)).convert("RGBA")
pixels = []
for red, green, blue, alpha in cloth.get_flattened_data():
    pixels.append((red, green, blue, alpha if green > red * 1.03 and green > blue * 1.06 else 0))
cloth.putdata(pixels)
cloth = cloth.crop(cloth.getbbox())
cloth.putdata([
    (round((red + green + blue) / 3 * 0.63), round((red + green + blue) / 3 * 0.89),
     round((red + green + blue) / 3 * 0.74), alpha)
    for red, green, blue, alpha in cloth.get_flattened_data()
])


def canvas():
    return Image.new("RGBA", canvas_size)


def cloth_panel(texture, points, bounds):
    left, top, right, bottom = bounds
    resized = texture.resize((right - left, bottom - top), Image.Resampling.NEAREST)
    panel = canvas()
    panel.alpha_composite(resized, (left, top))
    mask = Image.new("L", canvas_size)
    ImageDraw.Draw(mask).polygon(points, fill=255)
    panel.putalpha(ImageChops.multiply(panel.getchannel("A"), mask))
    return panel


def fill_texture(source):
    source = source.convert("RGBA")
    visible = [pixel for pixel in source.get_flattened_data() if pixel[3] > 0]
    replacement = visible[len(visible) // 2]
    source.putdata([pixel if pixel[3] > 0 else replacement for pixel in source.get_flattened_data()])
    return source


cloth_texture = fill_texture(cloth)
scarf = cloth_panel(
    cloth_texture,
    [(47, 229), (75, 217), (144, 217), (175, 230), (158, 270), (111, 310), (65, 269)],
    (47, 217, 176, 311),
)
scarf_draw = ImageDraw.Draw(scarf)
scarf_draw.line([(49, 233), (75, 244), (112, 249), (148, 242), (173, 232)], fill="#47765d", width=2)
scarf_draw.line([(76, 249), (110, 302), (150, 251)], fill="#699579", width=2)
scarf_draw.line([(68, 267), (111, 306), (157, 267)], fill="#315c49", width=2)

bow_source = wardrobe.crop((391, 225, 634, 359))
bow_source = bow_source.crop(bow_source.getbbox()).resize((119, 57), Image.Resampling.NEAREST)
bow = canvas()
bow.alpha_composite(bow_source, (51, 241))

knit_texture = wardrobe.crop((737, 284, 974, 359))
knit_texture = fill_texture(knit_texture)
knit = cloth_panel(
    knit_texture,
    [(42, 233), (68, 219), (150, 219), (180, 234), (170, 279), (146, 288), (75, 288), (51, 279)],
    (42, 219, 181, 289),
)
knit_draw = ImageDraw.Draw(knit)
knit_draw.line([(47, 239), (80, 250), (143, 250), (177, 237)], fill="#9e7025", width=3)
knit_draw.line([(53, 278), (82, 285), (144, 285), (169, 277)], fill="#9e7025", width=2)

beret_source = wardrobe.crop((28, 612, 324, 810))
beret_source = beret_source.crop(beret_source.getbbox()).resize((169, 103), Image.Resampling.NEAREST)
beret_full = canvas()
beret_full.alpha_composite(beret_source, (22, -21))
beret_back = beret_full.copy()
beret_front = beret_full.copy()
front_mask = Image.new("L", canvas_size)
ImageDraw.Draw(front_mask).rectangle((0, 33, 220, 86), fill=255)
beret_front.putalpha(ImageChops.multiply(beret_front.getchannel("A"), front_mask))

def clip_layer(bounds, size, position, rotation=0):
    sprite = wardrobe.crop(bounds)
    sprite = sprite.crop(sprite.getbbox()).resize(size, Image.Resampling.NEAREST)
    sprite = sprite.rotate(rotation, Image.Resampling.NEAREST, expand=True)
    result = canvas()
    result.alpha_composite(sprite, position)
    return result


daisy = clip_layer((413, 604, 622, 809), (38, 37), (24, 44), 10)
star = clip_layer((742, 608, 946, 810), (31, 31), (27, 47), -8)
foremask = Image.new("L", canvas_size)
ImageDraw.Draw(foremask).polygon([(27, 78), (40, 82), (46, 92), (37, 110), (20, 112)], fill=255)
foreground_small = head.copy()
foreground_small.putalpha(ImageChops.multiply(head.getchannel("A"), foremask))
earmask = Image.new("L", canvas_size)
ImageDraw.Draw(earmask).polygon([(141, 1), (163, 2), (179, 16), (188, 44), (169, 50), (143, 31)], fill=255)
ImageDraw.Draw(earmask).polygon([(28, 5), (50, 1), (67, 22), (67, 38), (47, 38), (27, 25)], fill=255)
foreground_beret = head.copy()
foreground_beret.putalpha(ImageChops.multiply(head.getchannel("A"), earmask))
assets = {
    "worn-scarf": scarf,
    "worn-bow": bow,
    "worn-knit": knit,
    "worn-beret-back": beret_back,
    "worn-beret": beret_front,
    "worn-daisy": daisy,
    "worn-star": star,
    "foreground-beret": foreground_beret,
    "foreground-daisy": foreground_small,
    "foreground-star": foreground_small,
}
for name, image in assets.items():
    image.quantize(colors=64).save(OUTPUT / f"{name}.png", optimize=True)


def composite(neck="", hat=""):
    result = canvas()
    for layer in [tail, body]:
        result.alpha_composite(layer)
    if neck:
        result.alpha_composite(assets[f"worn-{neck}"])
    if hat == "beret":
        result.alpha_composite(beret_back)
    result.alpha_composite(head)
    if hat:
        result.alpha_composite(assets[f"worn-{hat}"])
        result.alpha_composite(assets[f"foreground-{hat}"])
    return result


bare = composite()
wear_scarf = composite("scarf")
comparison = Image.new("RGBA", (664, 406), "#f8f0db")
comparison.alpha_composite(bare, (0, 0))
comparison.alpha_composite(wear_scarf, (332, 0))
comparison.save(ART / "bare-and-scarf.png")
all_items = Image.new("RGBA", (996, 812), "#f8f0db")
for index, (neck, hat) in enumerate([("scarf", ""), ("bow", ""), ("knit", ""), ("", "beret"), ("", "daisy"), ("", "star")]):
    all_items.alpha_composite(composite(neck, hat), ((index % 3) * 332, (index // 3) * 406))
all_items.save(ART / "worn-all-comparison.png")

eye_nose = (55, 72, 147, 164)
assert ImageChops.difference(bare.crop(eye_nose), wear_scarf.crop(eye_nose)).convert("RGB").getbbox() is None
face_regions = [(69, 88, 91, 111), (115, 88, 139, 111), (84, 112, 126, 168)]
for neck, hat in [("scarf", ""), ("bow", ""), ("knit", ""), ("", "beret"), ("", "daisy"), ("", "star")]:
    dressed = composite(neck, hat)
    assert all(
        ImageChops.difference(bare.crop(region), dressed.crop(region)).convert("RGB").getbbox() is None
        for region in face_regions
    ), f"{neck or hat} covers eyes, nose or mouth"
cloth_mask = assets["worn-scarf"].getchannel("A")
hidden_by_fur = sum(
    cloth_alpha > 0 and fur_alpha > 127
    for cloth_alpha, fur_alpha in zip(cloth_mask.get_flattened_data(), head.getchannel("A").get_flattened_data())
)
assert hidden_by_fur > 100
owned_files = [OUTPUT / f"{name}.png" for name in assets]
owned_files += [OUTPUT / f"{name}.png" for name in ["body", "tail", "head-open", "head-blink"]]
total_bytes = sum(path.stat().st_size for path in owned_files)
assert total_bytes < 250_000
(ART / "worn-verification.json").write_text(json.dumps({
    "wearable_source": {
        "scarf": "art/source/cat-ready-8.png - actual worn green cloth texture, recut to Samoyed shoulder curve",
        "bow": "art/source/wardrobe.png - cloth loops recut and fitted as a front-only tie",
        "knit": "art/source/wardrobe.png - front knitted fabric surface only, rear ring discarded",
        "headwear": "art/source/wardrobe.png - crown/brim and temple clips separately fitted",
    },
    "runtime_reads_product_icons": False,
    "canvas": list(canvas_size),
    "neck_depth_order": ["tail", "body", "worn-front-cloth", "head-and-chin-fur"],
    "hat_depth_order": ["beret-back", "head", "beret-front-band", "real-ear-foreground"],
    "eyes_nose_muzzle_unchanged_with_scarf": True,
    "eyes_nose_mouth_unchanged_all_six": True,
    "cloth_pixels_occluded_by_chin_fur": hidden_by_fur,
    "all_portrait_png_bytes": total_bytes,
    "comparison": "art/portrait/bare-and-scarf.png",
}, indent=2), encoding="utf-8")
# Three independent layers at opposite pointer responses expose neck seams and
# confirm that the garment follows its head rig rather than remaining fixed.
motion_check = Image.new("RGBA", (996, 406), "#f8f0db")
for index, look in enumerate([-1, 0, 1]):
    scene = canvas()
    turned_tail = tail.rotate(look * 12, Image.Resampling.NEAREST, center=(232, 361))
    scene.alpha_composite(turned_tail)
    scene.alpha_composite(body)
    rig = canvas()
    rig.alpha_composite(scarf)
    rig.alpha_composite(head)
    rig = rig.rotate(-look * 4, Image.Resampling.NEAREST, center=(106, 207))
    scene.alpha_composite(rig, (look * 6, 0))
    motion_check.alpha_composite(scene, (index * 332, 0))
motion_check.save(ART / "worn-motion-check.png")
print(json.dumps({"portrait_total_bytes": total_bytes, "cloth_pixels_behind_fur": hidden_by_fur}))
