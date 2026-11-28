"""Check the shipped GIFs against their runtime sprite sheets and index them for offline review."""

import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from prepare_assets import write_animation


ROOT = Path(__file__).resolve().parent
ASSETS = ROOT.parent / "apps/client/src/static/art"
FAMILIES = [
    ["cat", "golden", "silver", "cowcat", "ragdoll", "maine", "calico", "siamese"],
    ["shiba", "corgi", "husky", "collie", "samoyed", "rabbit", "otter", "budgie", "cockatiel"],
    ["action"],
]
BEHAVIORS = ["coffee", "meal", "grocery", "exercise", "shopping", "music", "medicine", "savings", "reading", "transit", "petcare", "chores", "bills", "travel"]


def sheet_for(pet, pose):
    group = ROOT / "variants" / pet
    names = [
        ROOT / "sprites" / f"{pet}-{pose}-sheet.png",
        group / f"{pose}-calibrated-runtime-sheet.png",
        group / ("locomotion-runtime-sheet.png" if pose == "walk" else f"{pose}-daily-runtime-sheet.png"),
        group / f"{pose}-runtime-sheet.png",
        group / f"{pose}-small-runtime-sheet.png",
    ]
    return next(path for path in names if path.is_file())


def inspect(clip):
    pet, pose = clip.stem.split("-", 1)
    sheet_path = sheet_for(pet, pose)
    with Image.open(clip) as gif, Image.open(sheet_path) as sheet:
        sheet = sheet.convert("RGBA")
        width, height = gif.size
        assert sheet.width % width == 0 and sheet.height % height == 0, "partial sprite cells"
        columns = sheet.width // width
        cells = columns * (sheet.height // height)
        assert gif.n_frames <= cells < gif.n_frames + columns, "sheet grid"
        assert gif.info.get("loop") == (None if pose in {"ready","settle"} else 0), "incorrect loop mode"
        seen, times = set(), []
        for index in range(cells):
            col, row = index % columns, index // columns
            rect = (col * width, row * height, (col + 1) * width, (row + 1) * height)
            tile = np.asarray(sheet.crop(rect))
            if index >= gif.n_frames:
                assert not tile[:, :, 3].any(), f"unplayed sprite in cell {index + 1}"
                continue
            gif.seek(index)
            actual = gif.convert("RGBA")
            rgba = np.asarray(actual)
            bounds = actual.getchannel("A").getbbox()
            assert bounds and bounds[0] > 0 and bounds[1] > 0 and bounds[2] < width and bounds[3] < height, f"empty or clipped frame {index + 1}"
            opaque = rgba[:, :, 3] > 0
            assert np.array_equal(opaque, tile[:, :, 3] >= 128), f"silhouette differs in cell {index + 1}"
            # GIF quantizes the original RGB values to a shared palette. Compare only visible content.
            delta = np.abs(rgba[:, :, :3][opaque].astype("int16") - tile[:, :, :3][opaque])
            assert delta.mean() < 8, f"colours or pose differ in cell {index + 1} ({delta.mean():.1f})"
            assert gif.info["duration"] > 0, f"no frame time at {index + 1}"
            seen.add(np.where(opaque[:, :, None], rgba, 0).tobytes())
            times.append(gif.info["duration"])
        assert len(seen) == len(times), "duplicate rendered frames"
    return {"id": clip.stem, "sheet": sheet_path.relative_to(ROOT).as_posix(), "size": [width, height],
            "columns": columns, "ms": times}


def encode(clip):
    with Image.open(clip) as gif, Image.open(sheet_for(*clip.stem.split("-", 1))) as sheet:
        width, height = gif.size
        columns = sheet.width // width
        assert sheet.height // height * columns >= gif.n_frames, "not enough cells to encode"
        frames, times = [], []
        for index in range(gif.n_frames):
            gif.seek(index)
            times.append(gif.info["duration"])
            x, y = index % columns * width, index // columns * height
            frames.append(sheet.crop((x, y, x + width, y + height)).convert("RGBA"))
    write_animation(frames, clip, times, repeat=clip.stem.split("-",1)[1] not in {"ready","settle"})


def contact_pages(clips, dest):
    dest.mkdir(parents=True, exist_ok=True)
    for family in FAMILIES:
        group = [clip for clip in clips if clip["id"].split("-")[0] in family]
        # A whole row is one motion in playback order, showing all poses including the loop endpoints.
        for start in range(0, len(group), 8):
            rows = group[start:start + 8]
            image = Image.new("RGB", (160 + max(len(clip["ms"]) for clip in rows) * 72, len(rows) * 78), "#f2ecdf")
            draw = ImageDraw.Draw(image)
            for row, clip in enumerate(rows):
                draw.text((5, row * 78 + 27), clip["id"], fill="#294137")
                with Image.open(ASSETS / (clip["id"] + ".gif")) as gif:
                    for index in range(gif.n_frames):
                        gif.seek(index)
                        sprite = gif.convert("RGBA").resize((72, 72), Image.Resampling.NEAREST)
                        image.paste(sprite, (160 + index * 72, row * 78), sprite)
            image.save(dest / f"{family[0]}-{start // 8 + 1}.png")


if __name__ == "__main__":
    args = argparse.ArgumentParser()
    args.add_argument("--encode", action="store_true", help="Re-encode runtime GIF colours and alpha from the final sheets, preserving timing")
    args.add_argument("--proofs", type=Path, help="Write review contact sheets outside the application package")
    args = args.parse_args()
    paths = sorted(ASSETS.glob("*.gif"))
    required = {f"{pet}-{pose}" for family in FAMILIES[:2] for pet in family for pose in ["idle", "happy", "eat", "walk", "ready","settle"]}
    required.update("action-" + pose for pose in BEHAVIORS)
    assert required <= {path.stem for path in paths}, "missing " + str(sorted(required - {path.stem for path in paths}))
    clips, errors = [], []
    for path in paths:
        try:
            if args.encode:
                encode(path)
            clips.append(inspect(path))
        except (AssertionError, StopIteration, OSError) as error:
            errors.append(f"{path.name}: {error or 'missing runtime sheet'}")
    if errors:
        raise SystemExit("\n".join(errors))
    index = "window.morebitClips = " + json.dumps(clips, ensure_ascii=False, separators=(",", ":")) + ";\n"
    (ROOT / "animation-index.js").write_text(index, encoding="utf-8")
    if args.proofs:
        contact_pages(clips, args.proofs)
    print(f"{len(clips)} GIFs and sprite sheets, {sum(len(clip['ms']) for clip in clips)} frames checked")
