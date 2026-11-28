"""Extract the improved generated 24-pose daily-action pet sheets."""

from pathlib import Path
import importlib.util
import json

import numpy as np
from PIL import Image
from scipy import ndimage
import entity_frames


ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT.parent.parent / "apps" / "client" / "src" / "static" / "art"
SPEC = importlib.util.spec_from_file_location("daily_extract", ROOT / "prepare_variants.py")
EXTRACT = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(EXTRACT)
TOOLS = EXTRACT.TOOLS


def authored_daily_rows(image):
    alpha = np.asarray(TOOLS.remove_magenta(image).getchannel("A"))
    counts = np.count_nonzero(alpha, axis=1)
    edges = [0]
    for division in [1, 2]:
        expected = image.height * division // 3
        radius = image.height // 10
        candidates = range(expected - radius, expected + radius)
        edges.append(min(candidates, key=lambda y: (counts[y], abs(y - expected))))
    edges.append(image.height)
    groups = []
    for top, bottom in zip(edges[:-1], edges[1:]):
        row = image.crop((0, top, image.width, bottom))
        clean = TOOLS.remove_magenta(row)
        mask = np.asarray(clean.getchannel("A"))
        labels, _ = ndimage.label(mask > 0, structure=np.ones((3, 3)))
        sizes = np.bincount(labels.ravel())
        sizes[0] = 0
        slices = ndimage.find_objects(labels)
        bodies = [
            bounds for index, bounds in enumerate(slices, 1)
            if bounds is not None and sizes[index] > sizes.max() * 0.3
            and bounds[0].stop - bounds[0].start > row.height * 0.3
        ]
        bodies.sort(key=lambda bounds: bounds[1].start)
        centers = [(bounds[1].start + bounds[1].stop) // 2 for bounds in bodies]
        boundaries = [0] + [(centers[index - 1] + centers[index]) // 2 for index in range(1, len(centers))] + [row.width]
        groups.append([
            EXTRACT.clean_fragments(clean.crop((left, 0, right, row.height)), len(groups) == 2)
            for left, right in zip(boundaries[:-1], boundaries[1:])
        ])
    return groups


def prepare(animal):
    directory = ROOT / animal["id"]
    source = directory / "daily-source.png"
    if not source.exists():
        return None
    print(json.dumps({"preparing_daily": animal["id"]}), flush=True)
    image = Image.open(source)
    groups = entity_frames.extract(image, TOOLS.remove_magenta, include_bowl=True)
    if animal["id"] == "cowcat":
        groups = [groups[0] + groups[1], groups[2], groups[3]]
    if len(groups) != 3:
        raise ValueError(f"{animal['id']} needs a manual daily action row map: {[len(group) for group in groups]}")
    cells = [cell for group in groups for cell in group]
    assert all(cell.getbbox() for cell in cells)
    width = max(cell.getbbox()[2] - cell.getbbox()[0] for cell in cells)
    height = max(cell.getbbox()[3] - cell.getbbox()[1] for cell in cells)
    scale = min(78 / width, 76 / height)
    contact = Image.new("RGB", (768, 1152), "#f5eddf")
    metadata = {
        "id": animal["id"],
        "name": animal["name"],
        "source": "TeleAPI xiadeng-image-1, improved daily actions",
        "requested_size": "1*1",
        "actual_resolution": list(image.size),
        "actual_poses_per_action": [len(group) for group in groups],
        "runtime_size": [192, 192],
        "camera": "front three-quarter toward right",
        "anchor": "bottom center at logical y=88 on 96x96",
        "actions": {},
    }
    for action_index, action in enumerate(["idle", "happy", "eat"]):
        frames = []
        authored = groups[action_index]
        raw_width = max(cell.width for cell in authored)
        raw_height = max(cell.height for cell in authored)
        raw_atlas = Image.new("RGBA", (raw_width * 4, raw_height * ((len(authored) + 3) // 4)))
        for index, cell in enumerate(authored):
            crop = cell.crop(cell.getbbox())
            logical = Image.new("RGBA", (96, 96))
            sprite = crop.resize((max(1, round(crop.width * scale)), max(1, round(crop.height * scale))), Image.Resampling.NEAREST)
            jump = [0, 0, 1, 4, 7, 3, 0, 0][min(7, round(index * 7 / max(1, len(authored) - 1)))] if action == "happy" else 0
            logical.alpha_composite(sprite, ((96 - sprite.width) // 2, 88 - jump - sprite.height))
            frames.append(logical.resize((192, 192), Image.Resampling.NEAREST))
            raw_x = (index % 4) * raw_width
            raw_y = (index // 4) * raw_height
            raw_atlas.alpha_composite(crop, (raw_x, raw_y))
        unique = EXTRACT.distinct_frames(frames)
        if unique < 5:
            raise ValueError(f"{animal['id']} {action} only has {unique} distinct poses")
        durations = [240 if action == "idle" else 150 if action == "happy" else 210] * len(frames)
        TOOLS.write_animation(frames, OUTPUT / f"{animal['id']}-{action}.gif", durations)
        atlas = Image.new("RGBA", (768, 192 * ((len(frames) + 3) // 4)))
        for index, frame in enumerate(frames):
            atlas.alpha_composite(frame, ((index % 4) * 192, (index // 4) * 192))
        atlas.save(directory / f"{action}-daily-runtime-sheet.png", optimize=True)
        raw_atlas.save(directory / f"{action}-daily-author-sheet.png", optimize=True)
        contact.paste(atlas.crop((0, 0, 768, min(384, atlas.height))), (0, action_index * 384), atlas.crop((0, 0, 768, min(384, atlas.height))))
        if action == "idle":
            frames[0].save(OUTPUT / f"{animal['id']}.png", optimize=True)
            crop = cells[0].crop(cells[0].getbbox())
            crop.save(directory / f"{animal['id']}-daily-author.png", optimize=True)
        metadata["actions"][action] = {
                "authored_frames": len(frames),
            "distinct_runtime_frames": unique,
            "interpolated_frames": 0,
            "bytes": (OUTPUT / f"{animal['id']}-{action}.gif").stat().st_size,
            "original_author_sheet_size": list(raw_atlas.size),
        }
    contact.save(directory / "daily-contact.png", optimize=True)
    (directory / "daily-verification.json").write_text(json.dumps(metadata, indent=2, ensure_ascii=False), encoding="utf-8")
    return metadata


if __name__ == "__main__":
    animals = json.loads((ROOT / "animals.json").read_text(encoding="utf-8"))
    records = [record for animal in animals if (record := prepare(animal)) is not None]
    (ROOT / "daily-verification.json").write_text(json.dumps(records, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps({"improved_daily_animals": len(records), "author_frames": sum(sum(record["actual_poses_per_action"]) for record in records)}))
