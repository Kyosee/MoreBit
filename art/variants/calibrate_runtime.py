"""Apply explicit reviewed action scales while keeping a shared foot baseline."""

from pathlib import Path
import importlib.util
import json
import sys

from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT.parent.parent / "apps" / "client" / "src" / "static" / "art"
SPEC = importlib.util.spec_from_file_location("calibration_tools", ROOT.parent / "prepare_assets.py")
TOOLS = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(TOOLS)
SCALES = {
    "calico": {"happy": 1.0, "eat": 1.0, "walk": 1.15},
    "siamese": {"happy": 1.0, "eat": 1.0, "walk": 1.15},
    "corgi": {"happy": 1.0, "eat": 1.0, "walk": 1.0},
    "collie": {"happy": 1.0, "eat": 1.0, "walk": 1.0},
    "budgie": {"happy": 1.0, "eat": 1.0, "walk": 1.35},
    "cockatiel": {"happy": 1.0, "eat": 1.0, "walk": 1.35},
    "golden": {"happy": 1.0, "eat": 1.0, "walk": 1.35},
    "silver": {"happy": 1.2, "eat": 1.15, "walk": 1.15},
    "ragdoll": {"happy": 1.0, "eat": 1.0, "walk": 1.2},
    "maine": {"happy": 1.0, "eat": 1.0, "walk": 1.3},
    "husky": {"happy": 1.15, "eat": 1.0, "walk": 1.1},
    "cowcat": {"happy": 1.0, "eat": 1.0, "walk": 1.15},
    "samoyed": {"happy": 1.0, "eat": 1.0, "walk": 1.0},
}


def apply(path, factor):
    with Image.open(path) as animation:
        frames, durations = [], []
        for index in range(animation.n_frames):
            animation.seek(index)
            frames.append(animation.convert("RGBA"))
            durations.append(animation.info["duration"])
    animal_id, action_name = path.stem.rsplit("-", 1)
    candidates = [
        ROOT / animal_id / "locomotion-runtime-sheet.png",
    ] if action_name == "walk" else [
        ROOT / animal_id / f"{action_name}-daily-runtime-sheet.png",
        ROOT / animal_id / f"{action_name}-small-runtime-sheet.png",
        ROOT / animal_id / f"{action_name}-runtime-sheet.png",
    ]
    if action_name == "walk":
        candidates.append(ROOT / animal_id / "walk-small-runtime-sheet.png")
        if animal_id == "collie":
            # This cycle has the same broad head and white chest as the sitting pup.
            candidates.reverse()
    raw_sheet = next((candidate for candidate in candidates if candidate.exists()), None)
    if raw_sheet is not None:
        atlas = Image.open(raw_sheet).convert("RGBA")
        frames = [
            atlas.crop(((index % 4) * 192, (index // 4) * 192, (index % 4 + 1) * 192, (index // 4 + 1) * 192))
            for index in range(len(frames))
        ]
    measured = {"before": list(frames[0].getbbox()), "factor": factor}
    output = []
    # Reserve room above the planted feet for the tallest pose in the entire clip.
    # Applying the limit once keeps a wingbeat from changing the animal's scale.
    scale_x, scale_y = factor if isinstance(factor, list) else (factor, factor)
    limits = [1.0]
    for frame in frames:
        left, top, right, bottom = frame.getbbox()
        limits.extend([180 / ((right-left)*scale_x), (min(184,bottom)-4) / ((bottom-top)*scale_y)])
    fit = min(limits)
    for frame in frames:
        bounds = frame.getbbox()
        crop = frame.crop(bounds)
        width = max(1, round(crop.width * scale_x * fit / 2)) * 2
        height = max(1, round(crop.height * scale_y * fit / 2)) * 2
        sprite = crop.resize((width, height), Image.Resampling.NEAREST)
        canvas = Image.new("RGBA", frame.size)
        canvas.alpha_composite(sprite, ((192 - width) // 2, min(184, bounds[3]) - height))
        output.append(canvas)
    measured["after"] = list(output[0].getbbox())
    if "--apply" in sys.argv:
        TOOLS.write_animation(output, path, durations)
        atlas = Image.new("RGBA", (768, 192 * ((len(output) + 3) // 4)))
        for index, frame in enumerate(output):
            atlas.alpha_composite(frame, ((index % 4) * 192, (index // 4) * 192))
        atlas.save(ROOT / animal_id / f"{action_name}-calibrated-runtime-sheet.png", optimize=True)
    return measured


if __name__ == "__main__":
    animals = json.loads((ROOT / "animals.json").read_text(encoding="utf-8"))
    report = []
    comparison = Image.new("RGB", (192 * 4, 150 * len(animals)), "#f5eddf")
    draw = ImageDraw.Draw(comparison)
    for animal_index, animal in enumerate(animals):
        record = {"id": animal["id"], "method": "Reviewed manual action scale calibration with intact silhouettes", "actions": {}}
        for action_index, action in enumerate(["idle", "happy", "eat", "walk"]):
            path = OUTPUT / f"{animal['id']}-{action}.gif"
            if action != "idle":
                record["actions"][action] = apply(path, SCALES[animal["id"]][action])
            with Image.open(path) as image:
                frame = image.convert("RGBA").resize((144, 144), Image.Resampling.NEAREST)
            comparison.paste(frame, (action_index * 192 + 24, animal_index * 150), frame)
            draw.text((action_index * 192 + 3, animal_index * 150), f"{animal['id']} {action}", fill="#49383d")
        report.append(record)
    comparison.save(ROOT / "scale-comparison.png", optimize=True)
    (ROOT / "scale-calibration.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps({"animals": len(report), "applied": "--apply" in sys.argv}))
