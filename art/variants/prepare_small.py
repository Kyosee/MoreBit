"""Prepare real TeleAPI author frames with explicitly recorded in-between processing."""

from pathlib import Path
import importlib.util
import json
import sys

import cv2
import numpy as np
from PIL import Image


ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT.parent.parent / "apps" / "client" / "src" / "static" / "art"
SPEC = importlib.util.spec_from_file_location("variant_extract", ROOT / "prepare_variants.py")
EXTRACT = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(EXTRACT)
TOOLS = EXTRACT.TOOLS
ACTIONS = ["idle", "happy", "eat", "walk"]
DURATIONS = {
    "idle": [280, 180, 220, 180, 280, 180, 220, 260],
    "happy": [150, 110, 130, 110, 140, 110, 160, 180],
    "eat": [260, 160, 220, 160, 220, 160, 220, 260],
    "walk": [120] * 8,
}


def in_between(start, end, fraction=0.5):
    left = cv2.cvtColor(np.asarray(start), cv2.COLOR_RGBA2GRAY)
    right = cv2.cvtColor(np.asarray(end), cv2.COLOR_RGBA2GRAY)
    flow = cv2.calcOpticalFlowFarneback(left, right, None, 0.5, 3, 15, 4, 5, 1.2, 0)
    grid_x, grid_y = np.meshgrid(np.arange(start.width), np.arange(start.height))
    mapped = cv2.remap(
        np.asarray(start),
        (grid_x - flow[:, :, 0] * fraction).astype(np.float32),
        (grid_y - flow[:, :, 1] * fraction).astype(np.float32),
        interpolation=cv2.INTER_NEAREST,
        borderMode=cv2.BORDER_CONSTANT,
        borderValue=(0, 0, 0, 0),
    )
    return Image.fromarray(mapped)


def prepare(animal):
    directory = ROOT / animal["id"]
    source = directory / "small-source.png"
    if not source.exists():
        return None
    image = Image.open(source)
    print(json.dumps({"preparing": animal["id"], "source_resolution": list(image.size)}), flush=True)
    columns, rows = 4, 4
    ranges = EXTRACT.column_edges(image.transpose(Image.Transpose.TRANSPOSE), rows)
    cells = []
    for top, bottom in ranges:
        row = image.crop((0, top, image.width, bottom))
        cells.extend(
            TOOLS.remove_magenta(row.crop((left, 0, right, row.height)))
            for left, right in EXTRACT.column_edges(row, columns)
        )
    cells = [
        EXTRACT.clean_fragments(cell, include_bowl=8 <= index < 12)
        for index, cell in enumerate(cells)
    ]
    raw_width = max(cell.getbbox()[2] - cell.getbbox()[0] for cell in cells if cell.getbbox())
    raw_height = max(cell.getbbox()[3] - cell.getbbox()[1] for cell in cells if cell.getbbox())
    scale = min(78 / raw_width, 78 / raw_height)
    contact = Image.new("RGB", (768, 1536), "#f5eddf")
    metadata = {
        "id": animal["id"],
        "name": animal["name"],
        "source": "TeleAPI xiadeng-image-1",
        "requested_size": "1*1",
        "actual_source_resolution": list(image.size),
        "source_grid": [columns, rows],
        "original_authored_poses_per_action": 4,
        "runtime_frames_per_action": 8,
        "in_between_method": "4 real authored poses plus 4 local optical-flow halfway frames, nearest-neighbor pixel sampling. Interpolated frames are not claimed as independent authored poses.",
        "runtime_resolution": [192, 192],
        "logical_resolution": [96, 96],
        "actions": {},
    }
    for action_index, action in enumerate(ACTIONS):
        poses = []
        authored_cells = [cell for cell in cells[action_index * 4 : action_index * 4 + 4] if cell.getbbox()]
        assert len(authored_cells) >= 3, f"{animal['id']} {action} has fewer than three authored poses"
        raw_atlas = Image.new("RGBA", (image.width, image.height // 4))
        for index, cell in enumerate(authored_cells):
            crop = cell.crop(cell.getbbox())
            raw_atlas.alpha_composite(crop, (index * (image.width // 4), (raw_atlas.height - crop.height) // 2))
            resized = crop.resize(
                (max(1, round(crop.width * scale)), max(1, round(crop.height * scale))),
                Image.Resampling.NEAREST,
            )
            pose = Image.new("RGBA", (96, 96))
            jump = [0, 1, 5, 0][index] if action == "happy" else 0
            if action == "walk" and animal["kind"] == "bird":
                jump = [0, 3, 7, 0][index]
            pose.alpha_composite(resized, ((96 - resized.width) // 2, 88 - jump - resized.height))
            poses.append(pose)
        frames = []
        timing = [(index // 2, 0 if index % 2 == 0 else 0.5) for index in range(8)]
        if len(poses) == 3:
            timing = [(0, 0), (0, 1 / 3), (0, 2 / 3), (1, 0), (1, 1 / 3), (1, 2 / 3), (2, 0), (2, 0.5)]
        for index, fraction in timing:
            frame = poses[index] if fraction == 0 else in_between(poses[index], poses[(index + 1) % len(poses)], fraction)
            frames.append(frame.resize((192, 192), Image.Resampling.NEAREST))
        TOOLS.write_animation(frames, OUTPUT / f"{animal['id']}-{action}.gif", DURATIONS[action])
        atlas = Image.new("RGBA", (768, 384))
        for index, frame in enumerate(frames):
            atlas.alpha_composite(frame, ((index % 4) * 192, (index // 4) * 192))
        atlas.save(directory / f"{action}-small-runtime-sheet.png", optimize=True)
        raw_atlas.save(directory / f"{action}-authored-source-sheet.png", optimize=True)
        contact.paste(atlas, (0, action_index * 384), atlas)
        if action == "idle":
            frames[0].save(OUTPUT / f"{animal['id']}.png", optimize=True)
            cell = cells[0]
            cell.crop(cell.getbbox()).save(directory / f"{animal['id']}-authored.png", optimize=True)
        with Image.open(OUTPUT / f"{animal['id']}-{action}.gif") as animation:
            metadata["actions"][action] = {
                "authored_poses": len(poses),
                "interpolated_frames": 8 - len(poses),
                "actual_gif_frames": animation.n_frames,
                "runtime_bytes": (OUTPUT / f"{animal['id']}-{action}.gif").stat().st_size,
                "source_sheet_resolution": list(raw_atlas.size),
            }
            assert animation.n_frames == 8
    contact.save(directory / "small-contact.png", optimize=True)
    (directory / "small-verification.json").write_text(
        json.dumps(metadata, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    return metadata


if __name__ == "__main__":
    animals = json.loads((ROOT / "animals.json").read_text(encoding="utf-8"))
    if len(sys.argv) > 1:
        animals = [animal for animal in animals if animal["id"] == sys.argv[1]]
    records = [record for animal in animals if (record := prepare(animal)) is not None]
    (ROOT / "small-verification.json").write_text(
        json.dumps(records, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(json.dumps({"real_generated_animals": len(records), "runtime_files": len(records) * 5}))
