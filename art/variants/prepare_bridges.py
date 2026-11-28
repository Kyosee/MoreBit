"""Assemble real same-animal contact poses into brief ready/settle transitions."""

from pathlib import Path
import json
import sys

from PIL import Image

import importlib.util


ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT.parent.parent / "apps" / "client" / "src" / "static" / "art"
SPEC = importlib.util.spec_from_file_location("bridge_asset_tools", ROOT.parent / "prepare_assets.py")
TOOLS = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(TOOLS)
EXTRACT_SPEC = importlib.util.spec_from_file_location("bridge_extract", ROOT / "prepare_variants.py")
EXTRACT = importlib.util.module_from_spec(EXTRACT_SPEC)
EXTRACT_SPEC.loader.exec_module(EXTRACT)
MOTION_SPEC = importlib.util.spec_from_file_location("bridge_motion_extract", ROOT / "prepare_locomotion.py")
MOTION = importlib.util.module_from_spec(MOTION_SPEC)
MOTION_SPEC.loader.exec_module(MOTION)
DURATIONS = [80, 80, 90, 90, 100, 120]


def gif_frame(path, index):
    with Image.open(path) as image:
        image.seek(min(index, image.n_frames - 1))
        return image.convert("RGBA")


def sheet_frame(path, index):
    image = Image.open(path).convert("RGBA")
    return image.crop(((index % 4) * 192, (index // 4) * 192, (index % 4 + 1) * 192, (index // 4 + 1) * 192))


def prepare(animal):
    name = animal["id"]
    directory = ROOT / name
    idle_sheet = next(path for path in [
        directory / "idle-daily-runtime-sheet.png", directory / "idle-runtime-sheet.png",
        directory / "idle-small-runtime-sheet.png",
    ] if path.is_file())
    idle = sheet_frame(idle_sheet, 0)
    look = sheet_frame(idle_sheet, 1)
    if name == "samoyed":
        crouch = gif_frame(OUTPUT / f"{name}-walk.gif", 3)
        land = gif_frame(OUTPUT / f"{name}-walk.gif", 2)
    else:
        crouch = gif_frame(OUTPUT / f"{name}-happy.gif", 1)
        with Image.open(OUTPUT / f"{name}-happy.gif") as animation:
            land_index = max(1, animation.n_frames - 2)
        land = gif_frame(OUTPUT / f"{name}-happy.gif", land_index)
    approach = gif_frame(OUTPUT / f"{name}-walk.gif", 1)
    stance = sheet_frame(directory / "walk-calibrated-runtime-sheet.png", 0)
    ready = [idle, look, crouch, land, approach, stance]
    metadata = {
        "id": name,
        "source": "Selected real same-animal TeleAPI poses from delivered idle/happy/walk",
        "method": "Contact poses assembled directly, no cross-animal substitution, no crossfade or bitmap blending",
        "duration_ms": 560,
        "runtime_size": [192, 192],
        "ready_pose_sources": ["idle frame 0", "idle frame 1", "happy anticipation", "happy landing", "walk frame 1", "walk frame 0"],
        "settle_method": "reverse of ready, ends on exact idle frame 0",
        "anchor": "bottom center on each delivered sprite canvas",
    }
    if animal["kind"] == "bird":
        with Image.open(OUTPUT / f"{name}-walk.gif") as animation:
            walk_count = animation.n_frames
        ready = [
            idle,
            look,
            gif_frame(OUTPUT / f"{name}-happy.gif", 1),
            gif_frame(OUTPUT / f"{name}-walk.gif", walk_count - 2),
            gif_frame(OUTPUT / f"{name}-walk.gif", walk_count - 1),
            stance,
        ]
        metadata["ready_pose_sources"] = [
            "idle frame 0",
            "idle frame 1",
            "happy anticipation frame 1",
            "walk penultimate folded-wing standing frame",
            "walk final folded-wing standing frame",
            "exact walk frame 0",
        ]
        metadata["method"] = "Same-bird anticipation and folded-wing contact poses, avoiding the prone happy landing"
    source = directory / "ready-source.png"
    if source.exists():
        image = Image.open(source)
        cells = []
        for top, bottom in MOTION.infer_rows(image):
            row = image.crop((0, top, image.width, bottom))
            cells.extend(
                EXTRACT.clean_fragments(TOOLS.remove_magenta(row.crop((left, 0, right, row.height))), False)
                for left, right in EXTRACT.column_edges(row, 4)
            )
        if all(cell.getbbox() for cell in cells):
            width = max(cell.getbbox()[2] - cell.getbbox()[0] for cell in cells)
            height = max(cell.getbbox()[3] - cell.getbbox()[1] for cell in cells)
            scale = min(78 / width, 78 / height)
            poses = []
            selected = [cells[round((index + 1) * (len(cells) - 1) / 7)] for index in range(6)]
            for cell in selected:
                cropped = cell.crop(cell.getbbox())
                sprite = cropped.resize((max(1, round(cropped.width * scale)), max(1, round(cropped.height * scale))), Image.Resampling.NEAREST)
                canvas = Image.new("RGBA", (96, 96))
                canvas.alpha_composite(sprite, ((96 - sprite.width) // 2, 88 - sprite.height))
                poses.append(canvas.resize((192, 192), Image.Resampling.NEAREST))
            ready = [idle, *poses, stance]
            metadata["source"] = "TeleAPI independent same-animal ready source, with exact delivered idle and walk endpoints"
            metadata["source_resolution"] = list(image.size)
            metadata["source_authored_frames"] = len(cells)
            metadata["ready_pose_sources"] = ["exact idle endpoint", "six independent generated transition poses", "exact walk endpoint"]
    for action, frames in [("ready", ready), ("settle", list(reversed(ready)))]:
        durations = [70] * 8 if len(frames) == 8 else DURATIONS
        for frame in frames:
            frame.info.clear()
        TOOLS.write_animation(frames, OUTPUT / f"{name}-{action}.gif", durations, repeat=False)
        atlas = Image.new("RGBA", (768, 384))
        for index, frame in enumerate(frames):
            atlas.alpha_composite(frame, ((index % 4) * 192, (index // 4) * 192))
        atlas.save(directory / f"{action}-runtime-sheet.png", optimize=True)
        with Image.open(OUTPUT / f"{name}-{action}.gif") as animation:
            duration = 0
            for index in range(animation.n_frames):
                animation.seek(index)
                duration += animation.info["duration"]
            assert duration == 560
    (directory / "bridge-verification.json").write_text(json.dumps(metadata, indent=2, ensure_ascii=False), encoding="utf-8")
    return metadata


if __name__ == "__main__":
    animals = json.loads((ROOT / "animals.json").read_text(encoding="utf-8"))
    if len(sys.argv) > 1:
        animals = [animal for animal in animals if animal["id"] in sys.argv[1:]]
    records = [prepare(animal) for animal in animals]
    (ROOT / "bridge-verification.json").write_text(json.dumps(records, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps({"animals": len(records), "bridges": len(records) * 2, "duration_ms": 560}))
