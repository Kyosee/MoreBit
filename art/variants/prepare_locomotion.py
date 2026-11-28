"""Extract independent generated animal locomotion poses and inspect true frame counts."""

from pathlib import Path
import importlib.util
import json
import sys

import numpy as np
from PIL import Image
import entity_frames


ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT.parent.parent / "apps" / "client" / "src" / "static" / "art"
SPEC = importlib.util.spec_from_file_location("locomotion_extract", ROOT / "prepare_variants.py")
EXTRACT = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(EXTRACT)
TOOLS = EXTRACT.TOOLS


def infer_rows(image):
    alpha = np.asarray(TOOLS.remove_magenta(image).getchannel("A"))
    active = np.count_nonzero(alpha, axis=1) > image.width * 0.03
    spans = []
    begin = None
    for row, value in enumerate(active):
        if value and begin is None:
            begin = row
        if not value and begin is not None:
            if row - begin > image.height * 0.05:
                spans.append((begin, row))
            begin = None
    if begin is not None:
        spans.append((begin, len(active)))
    if len(spans) < 2 or len(spans) > 8:
        raise ValueError(f"Expected two to eight authored sprite rows, got {spans}")
    edges = [0] + [(spans[index - 1][1] + spans[index][0]) // 2 for index in range(1, len(spans))] + [image.height]
    return list(zip(edges[:-1], edges[1:]))


def prepare(animal):
    directory = ROOT / animal["id"]
    source = directory / "locomotion-source.png"
    if not source.exists():
        return None
    image = Image.open(source)
    print(json.dumps({"preparing_locomotion": animal["id"]}), flush=True)
    groups = entity_frames.extract(image, TOOLS.remove_magenta)
    cells = [cell for group in groups for cell in group]
    assert all(cell.getbbox() for cell in cells)
    width = max(cell.getbbox()[2] - cell.getbbox()[0] for cell in cells)
    height = max(cell.getbbox()[3] - cell.getbbox()[1] for cell in cells)
    scale = min(78 / width, 76 / height)
    frames = []
    for cell in cells:
        crop = cell.crop(cell.getbbox())
        sprite = crop.resize((max(1, round(crop.width * scale)), max(1, round(crop.height * scale))), Image.Resampling.NEAREST)
        frame = Image.new("RGBA", (96, 96))
        frame.alpha_composite(sprite, ((96 - sprite.width) // 2, 88 - sprite.height))
        frames.append(frame.resize((192, 192), Image.Resampling.NEAREST))
    unique = EXTRACT.distinct_frames(frames)
    assert unique >= 8
    TOOLS.write_animation(frames, OUTPUT / f"{animal['id']}-walk.gif", [110] * len(frames))
    atlas = Image.new("RGBA", (768, 192 * ((len(frames) + 3) // 4)))
    for index, frame in enumerate(frames):
        atlas.alpha_composite(frame, ((index % 4) * 192, (index // 4) * 192))
    atlas.save(directory / "locomotion-runtime-sheet.png", optimize=True)
    preview = Image.new("RGB", atlas.size, "#f5eddf")
    preview.paste(atlas, mask=atlas.getchannel("A"))
    preview.save(directory / "locomotion-contact.png", optimize=True)
    metadata = {
        "id": animal["id"],
        "name": animal["name"],
        "source": "TeleAPI xiadeng-image-1, independent locomotion request",
        "requested_size": "1*1",
        "actual_resolution": list(image.size),
        "original_authored_frames": len(cells),
        "actual_row_counts": [len(group) for group in groups],
        "distinct_runtime_frames": unique,
        "interpolated_frames": 0,
        "runtime_size": [192, 192],
        "camera": "side-facing right",
        "anchor": "bottom center, logical baseline y=88 on 96x96 canvas",
        "animal_motion": "hop and wingbeat" if animal["kind"] == "bird" else "quadrupedal walk/trot",
        "bytes": (OUTPUT / f"{animal['id']}-walk.gif").stat().st_size,
    }
    (directory / "locomotion-verification.json").write_text(json.dumps(metadata, ensure_ascii=False, indent=2), encoding="utf-8")
    return metadata


if __name__ == "__main__":
    animals = json.loads((ROOT / "animals.json").read_text(encoding="utf-8"))
    if len(sys.argv) > 1:
        animals = [animal for animal in animals if animal["id"] == sys.argv[1]]
    records = [record for animal in animals if (record := prepare(animal)) is not None]
    (ROOT / "locomotion-verification.json").write_text(json.dumps(records, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"generated_locomotion_animals": len(records), "author_frames": sum(record["original_authored_frames"] for record in records)}))
