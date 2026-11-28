"""Extract the authored 32-pose TeleAPI pet atlases without inventing poses."""

from pathlib import Path
import importlib.util
import json

import numpy as np
from PIL import Image, ImageChops
from scipy import ndimage


ROOT = Path(__file__).resolve().parent
PROJECT = ROOT.parent.parent
OUTPUT = PROJECT / "apps" / "client" / "src" / "static" / "art"
SPEC = importlib.util.spec_from_file_location("morebit_asset_tools", ROOT.parent / "prepare_assets.py")
TOOLS = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(TOOLS)
ACTIONS = ["idle", "happy", "eat", "walk"]
DURATIONS = {
    "idle": [400, 240, 220, 240, 220, 220, 220, 400],
    "happy": [160, 130, 120, 110, 130, 120, 150, 240],
    "eat": [280, 180, 180, 200, 180, 220, 240, 300],
    "walk": [120] * 8,
}


def distinct_frames(frames):
    unique = []
    for frame in frames:
        if not any(ImageChops.difference(frame, prior).convert("RGB").getbbox() is None for prior in unique):
            unique.append(frame)
    return len(unique)


def column_edges(row, columns):
    alpha = np.asarray(TOOLS.remove_magenta(row).getchannel("A"))
    counts = np.count_nonzero(alpha, axis=0)
    edges = [0]
    for division in range(1, columns):
        expected = round(row.width * division / columns)
        radius = round(row.width / columns * 0.3)
        candidates = range(max(0, expected - radius), min(row.width, expected + radius))
        edges.append(min(candidates, key=lambda position: (counts[position], abs(position - expected))))
    edges.append(row.width)
    return list(zip(edges[:-1], edges[1:]))


def clean_fragments(cell, include_bowl):
    pixels = np.array(cell)
    labels, count = ndimage.label(pixels[:, :, 3] > 0, structure=np.ones((3, 3)))
    if count == 0:
        return cell
    areas = np.bincount(labels.ravel())
    areas[0] = 0
    main_label = int(areas.argmax())
    keep = labels == main_label
    if include_bowl:
        slices = ndimage.find_objects(labels)
        main_slice = slices[main_label - 1]
        for label_index, bounds in enumerate(slices, start=1):
            if bounds is None or label_index == main_label:
                continue
            if areas[label_index] >= areas[main_label] * 0.015 and bounds[0].start > main_slice[0].start:
                keep |= labels == label_index
    pixels[~keep] = 0
    return Image.fromarray(pixels)


def split_atlas(sheet, layouts):
    for rows, columns in layouts:
        try:
            ranges = TOOLS.row_ranges(sheet, rows=rows)
            cells = []
            for top, bottom in ranges:
                row = sheet.crop((0, top, sheet.width, bottom))
                cells.extend(
                    TOOLS.remove_magenta(row.crop((left, 0, right, row.height)))
                    for left, right in column_edges(row, columns)
                )
            if all(cell.getbbox() for cell in cells):
                return cells, columns, rows, ranges
        except ValueError:
            continue
    raise ValueError("Generated image does not contain a clean atlas")


def prepare(animal):
    directory = ROOT / animal["id"]
    source = next((path for path in directory.glob("source.*") if path.suffix in {".png", ".webp", ".jpg"}), None)
    if source is None:
        return None
    sheet = Image.open(source)
    cells, columns, rows, ranges = split_atlas(sheet, [(8, 4), (4, 8)])
    cells = [
        clean_fragments(cell, include_bowl=16 <= index < 24)
        for index, cell in enumerate(cells)
    ]
    walk_source = directory / "walk-source.png"
    if walk_source.exists():
        walk_sheet = Image.open(walk_source)
        walk_cells, _, _, _ = split_atlas(walk_sheet, [(2, 4), (1, 8), (4, 2)])
        cells[24:32] = [clean_fragments(cell, include_bowl=False) for cell in walk_cells]
    bounds = [cell.getbbox() for cell in cells]
    if any(bound is None for bound in bounds):
        raise ValueError(f"{animal['id']} has an empty authored cell")
    max_width = max(bound[2] - bound[0] for bound in bounds)
    max_height = max(bound[3] - bound[1] for bound in bounds)
    runtime_limit = 74 if animal["kind"] == "bird" else 78
    high_limit = 408 if animal["kind"] == "bird" else 440
    runtime_scale = min(runtime_limit / max_width, runtime_limit / max_height)
    high_scale = min(high_limit / max_width, high_limit / max_height, 1)
    record = {
        "id": animal["id"],
        "name": animal["name"],
        "source_size": list(sheet.size),
        "source_grid": [columns, rows],
        "source_cell_width": round(sheet.width / columns),
        "source_row_ranges": ranges,
        "source_max_visible_pose": [max_width, max_height],
        "high_resolution_scale": high_scale,
        "runtime_size": [192, 192],
        "camera": "front-right three-quarter for idle/happy/eat, right-facing side view for walk",
        "actions": {},
    }
    if walk_source.exists():
        record["walk_source_size"] = list(walk_sheet.size)
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for action_index, action in enumerate(ACTIONS):
        authored = cells[action_index * 8 : action_index * 8 + 8]
        if action == "walk" and walk_source.exists():
            width = max(cell.getbbox()[2] - cell.getbbox()[0] for cell in authored)
            height = max(cell.getbbox()[3] - cell.getbbox()[1] for cell in authored)
            runtime_scale = min(runtime_limit / width, runtime_limit / height)
            high_scale = min(high_limit / width, high_limit / height, 1)
        runtime = []
        high_frames = []
        for index, cell in enumerate(authored):
            cropped = cell.crop(cell.getbbox())
            frame = Image.new("RGBA", (96, 96))
            scaled = cropped.resize(
                (max(1, round(cropped.width * runtime_scale)), max(1, round(cropped.height * runtime_scale))),
                Image.Resampling.NEAREST,
            )
            lift = 0
            if action == "happy":
                lift = [0, 0, 2, 5, 7, 4, 0, 0][index]
            if action == "walk" and animal["kind"] == "bird":
                lift = [0, 1, 5, 9, 12, 9, 4, 0][index]
            frame.alpha_composite(scaled, ((96 - scaled.width) // 2, 89 - lift - scaled.height))
            runtime.append(frame.resize((192, 192), Image.Resampling.NEAREST))
            high = Image.new("RGBA", (512, 512))
            high_sprite = cropped.resize(
                (max(1, round(cropped.width * high_scale)), max(1, round(cropped.height * high_scale))),
                Image.Resampling.NEAREST,
            )
            high.alpha_composite(
                high_sprite,
                ((512 - high_sprite.width) // 2, 480 - round(lift * 512 / 96) - high_sprite.height),
            )
            high_frames.append(high)
        unique = distinct_frames(runtime)
        if unique < 8:
            raise ValueError(f"{animal['id']} {action} only has {unique} distinct authored frames")
        TOOLS.write_animation(runtime, OUTPUT / f"{animal['id']}-{action}.gif", DURATIONS[action])
        runtime_sheet = Image.new("RGBA", (768, 384))
        high_sheet = Image.new("RGBA", (2048, 1024))
        for index, (frame, high) in enumerate(zip(runtime, high_frames)):
            runtime_sheet.alpha_composite(frame, ((index % 4) * 192, (index // 4) * 192))
            high_sheet.alpha_composite(high, ((index % 4) * 512, (index // 4) * 512))
        runtime_sheet.save(directory / f"{action}-runtime-sheet.png", optimize=True)
        high_sheet.save(directory / f"{action}-high-sheet.png", optimize=True)
        if action == "idle":
            runtime[0].save(OUTPUT / f"{animal['id']}.png", optimize=True)
            high_frames[0].save(directory / f"{animal['id']}-high.png", optimize=True)
        with Image.open(OUTPUT / f"{animal['id']}-{action}.gif") as animation:
            if animation.n_frames != 8:
                raise ValueError(f"{animal['id']} {action} lost authored frames")
            bytes_count = (OUTPUT / f"{animal['id']}-{action}.gif").stat().st_size
        record["actions"][action] = {
            "frames": len(runtime),
            "distinct_authored_frames": unique,
            "gif_bytes": bytes_count,
            "duration_ms": sum(DURATIONS[action]),
            "high_sheet_size": list(high_sheet.size),
        }
    contact = Image.new("RGB", (768, 1536), "#f5eddf")
    for action_index, action in enumerate(ACTIONS):
        image = Image.open(directory / f"{action}-runtime-sheet.png").convert("RGBA")
        contact.paste(image, (0, action_index * 384), image)
    contact.save(directory / "contact.png", optimize=True)
    (directory / "verification.json").write_text(
        json.dumps(record, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    return record


if __name__ == "__main__":
    animals = json.loads((ROOT / "animals.json").read_text(encoding="utf-8"))
    reports = [report for animal in animals if (report := prepare(animal)) is not None]
    print(json.dumps(reports, indent=2, ensure_ascii=False))
