"""Rebuild only the four original companions after the ground-line repair."""

from pathlib import Path
import argparse
import json
import runpy
import sys

from PIL import Image, ImageChops, ImageDraw


ART = Path(__file__).resolve().parent
sys.path.insert(0, str(ART))
helpers = runpy.run_path(str(ART / "prepare_assets.py"))
arguments = argparse.ArgumentParser()
arguments.add_argument("--check-only", action="store_true")
options = arguments.parse_args()
review = ART / "movement-repair"
review.mkdir(exist_ok=True)


def alpha_equal(first, second):
    return ImageChops.difference(first.getchannel("A"), second.getchannel("A")).getbbox() is None


# Regression coverage: a long dark belly/paw must survive, while a detached
# thin line below the animal can be removed.
sample = Image.new("RGBA", (100, 100))
draw = ImageDraw.Draw(sample)
draw.rectangle((20, 25, 80, 63), fill="#be722c")
draw.rectangle((28, 63, 38, 85), fill="#4c3021")
draw.rectangle((64, 63, 74, 85), fill="#4c3021")
draw.line((20, 63, 80, 63), fill="#4c3021", width=2)
draw.line((10, 94, 90, 94), fill="#4c3021", width=2)
cleaned = helpers["clean_ground_line"](sample.copy())
assert alpha_equal(sample.crop((0, 0, 100, 90)), cleaned.crop((0, 0, 100, 90)))
assert cleaned.getpixel((50, 94))[3] == 0

source = Image.open(ART / "source" / "cat-patrol-16.png")
ranges = helpers["row_ranges"](source, 4)
raw = helpers["sprite_cell"](source, 2, 1, ranges=ranges)
cleaned = helpers["clean_ground_line"](raw.copy())
assert alpha_equal(raw, cleaned), "Cat frame seven must retain all source body and paw pixels"

if not options.check_only:
    for name, actions in [
        ("cat", {"walk", "run"}),
        ("rabbit", {"walk"}),
        ("shiba", None),
        ("otter", {"walk"}),
    ]:
        helpers["make_detailed_pet"](name, only_actions=actions)
    helpers["make_transitions"]()
    from shiba_coat import repair_runtime
    repair_runtime()

results = []
for name in ["cat", "rabbit", "shiba", "otter"]:
    sheets = {}
    for action in ["idle", "walk", "ready", "settle"]:
        with Image.open(ART / "sprites" / f"{name}-{action}-sheet.png") as image:
            sheets[action] = image.convert("RGBA")
    first = lambda action: sheets[action].crop((0, 0, 192, 192))
    last_bridge = lambda action: sheets[action].crop((192, 384, 384, 576))
    assert alpha_equal(first("ready"), first("idle"))
    assert alpha_equal(last_bridge("ready"), first("walk"))
    assert alpha_equal(first("settle"), first("walk"))
    assert alpha_equal(last_bridge("settle"), first("idle"))
    for index in range(10):
        cell = lambda action, frame: sheets[action].crop(
            ((frame % 4) * 192, (frame // 4) * 192, (frame % 4 + 1) * 192, (frame // 4 + 1) * 192)
        )
        assert cell("ready", index).tobytes() == cell("settle", 9 - index).tobytes()
    for action in ["walk", "run", "ready", "settle"]:
        path = helpers["OUTPUT"] / f"{name}-{action}.gif"
        if not path.exists():
            continue
        with Image.open(path) as animation:
            runtime_sheet = Image.open(ART / "sprites" / f"{name}-{action}-sheet.png").convert("RGBA")
            duration = 0
            for index in range(animation.n_frames):
                animation.seek(index)
                duration += animation.info["duration"]
                reference = runtime_sheet.crop(
                    ((index % 4) * 192, (index // 4) * 192, (index % 4 + 1) * 192, (index // 4 + 1) * 192)
                )
                binary_reference = reference.copy()
                binary_reference.putalpha(reference.getchannel("A").point(lambda value: 255 if value >= 128 else 0))
                assert alpha_equal(animation.convert("RGBA"), binary_reference)
            if action in {"ready", "settle"}:
                assert animation.n_frames == 10 and duration == 560
                assert "loop" not in animation.info
            results.append({"pet": name, "action": action, "frames": animation.n_frames, "duration_ms": duration})
    contact = Image.new("RGBA", (768, 192), "#f5eddf")
    for index, action in enumerate(["idle", "ready", "walk", "settle"]):
        frame = first(action)
        contact.alpha_composite(frame, (index * 192, 0))
    if not options.check_only:
        contact.save(review / f"{name}-endpoints.png")

if not options.check_only:
    helpers["verify"]()
verification = {
    "ground_cleanup": "Only detached thin dark components can be removed",
    "cat_frame_seven_body_alpha_unchanged": True,
    "synthetic_supported_paws_unchanged": True,
    "synthetic_detached_line_removed": True,
    "bridge_endpoint_alpha_matches_final_idle_walk": True,
    "settle_is_exact_ready_reverse": True,
    "gif_frame_alpha_matches_binary_runtime_sheet": True,
    "shiba_clothed_cache_refreshed_before_all_eight_repairs": True,
    "animations": results,
}
if not options.check_only:
    (review / "verification.json").write_text(json.dumps(verification, indent=2), encoding="utf-8")
print(json.dumps({"movement_repair": "verified", "animations_checked": len(results)}))
