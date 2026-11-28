"""Remove the baked green neckerchief from generated Shiba pixels."""

from pathlib import Path
import json

import cv2
import numpy as np
from PIL import Image, ImageChops


ART = Path(__file__).resolve().parent
EVIDENCE = ART / "shiba-coat"
EVIDENCE.mkdir(parents=True, exist_ok=True)


def bare_coat(image):
    """Inpaint only green cloth and its nearby dark seam, preserving alpha."""
    source = np.array(image.convert("RGBA"))
    rgb = source[:, :, :3]
    red, green, blue = [rgb[:, :, index].astype(np.int16) for index in range(3)]
    cloth = (green - red > 5) & (green - blue > 8) & (source[:, :, 3] > 127)
    if not cloth.any():
        return image
    mask = cv2.dilate(cloth.astype(np.uint8), np.ones((5, 5), np.uint8))
    mask = (mask > 0) & (source[:, :, 3] > 127)
    background_safe = rgb.copy()
    opaque = source[:, :, 3] > 127
    background_safe[~opaque] = (217, 175, 115)
    repaired = cv2.inpaint(background_safe, mask.astype(np.uint8) * 255, 4, cv2.INPAINT_TELEA)
    valid = opaque & ~mask & (red >= green) & (red >= blue) & (red > 80)
    palette = np.unique(rgb[valid], axis=0).astype(np.int16)
    if not len(palette):
        return image
    # Match to existing fur shades so inpainting cannot introduce smooth
    # off-palette pixels. The 2x runtime resize preserves a sharp pixel grid.
    patched = repaired[mask].astype(np.int16)
    distances = ((patched[:, None, :] - palette[None, :, :]).astype(np.float32) ** 2).sum(axis=2)
    repaired[mask] = palette[distances.argmin(axis=1)].astype(np.uint8)
    result = source.copy()
    result[:, :, :3][mask] = repaired[mask]
    assert np.array_equal(result[:, :, 3], source[:, :, 3])
    return Image.fromarray(result)


def repair_runtime():
    import runpy
    helpers = runpy.run_path(str(ART / "prepare_assets.py"))
    original_dir = EVIDENCE / "before"
    original_dir.mkdir(parents=True, exist_ok=True)
    sheets = sorted((ART / "sprites").glob("shiba-*-sheet.png"))
    summaries = []
    previews = []
    for path in sheets:
        if "-native-" in path.name:
            continue
        action = path.name.removeprefix("shiba-").removesuffix("-sheet.png")
        runtime = helpers["OUTPUT"] / f"shiba-{action}.gif"
        if not runtime.exists():
            continue
        before_path = original_dir / path.name
        if not before_path.exists():
            before_path.write_bytes(path.read_bytes())
        sheet = Image.open(before_path).convert("RGBA")
        with Image.open(runtime) as animation:
            count = animation.n_frames
            durations = []
            for index in range(count):
                animation.seek(index)
                durations.append(animation.info["duration"])
        frames = []
        before_frames = []
        mask_records = []
        neck_sheet = Image.new("RGBA", sheet.size)
        for index in range(count):
            cell = sheet.crop(((index % 4) * 192, (index // 4) * 192, (index % 4 + 1) * 192, (index // 4 + 1) * 192))
            before_frames.append(cell)
            raw = np.array(cell)
            red, green, blue = [raw[:, :, channel].astype(np.int16) for channel in range(3)]
            green_mask = (green - red > 5) & (green - blue > 8) & (raw[:, :, 3] > 127)
            cloth_mask = cv2.dilate(green_mask.astype(np.uint8), np.ones((5, 5), np.uint8))
            cloth_mask = (cloth_mask > 0) & (raw[:, :, 3] > 127)
            neck_pixels = raw.copy()
            neck_pixels[:, :, 3] = np.where(cloth_mask, raw[:, :, 3], 0)
            neck = Image.fromarray(neck_pixels)
            neck_sheet.alpha_composite(neck, ((index % 4) * 192, (index // 4) * 192))
            nonzero = np.argwhere(cloth_mask)
            mask_records.append({
                "frame": index,
                "bounds": [int(nonzero[:, 1].min()), int(nonzero[:, 0].min()), int(nonzero[:, 1].max() + 1), int(nonzero[:, 0].max() + 1)] if len(nonzero) else None,
                "visible_cloth_pixels": int(cloth_mask.sum()),
            })
            small = cell.resize((96, 96), Image.Resampling.NEAREST)
            frames.append(bare_coat(small).resize((192, 192), Image.Resampling.NEAREST))
        repaired = Image.new("RGBA", sheet.size)
        for index, frame in enumerate(frames):
            repaired.alpha_composite(frame, ((index % 4) * 192, (index // 4) * 192))
        repaired.save(path, optimize=True)
        neck_sheet.save(ART / "sprites" / f"shiba-{action}-neck.png", optimize=True)
        if action == "idle":
            frames[0].save(helpers["OUTPUT"] / "shiba.png", optimize=True)
        if action == "settle":
            ready_sheet = Image.open(ART / "sprites" / "shiba-ready-sheet.png").convert("RGBA")
            frames = [
                ready_sheet.crop(((index % 4) * 192, (index // 4) * 192, (index % 4 + 1) * 192, (index // 4 + 1) * 192))
                for index in reversed(range(count))
            ]
        if action in {"ready", "settle"}:
            idle_sheet = Image.open(ART / "sprites" / "shiba-idle-sheet.png").convert("RGBA")
            walk_sheet = Image.open(ART / "sprites" / "shiba-walk-sheet.png").convert("RGBA")
            idle_frame = idle_sheet.crop((0, 0, 192, 192))
            walk_frame = walk_sheet.crop((0, 0, 192, 192))
            if action == "ready":
                frames[0], frames[-1] = idle_frame, walk_frame
            else:
                frames[0], frames[-1] = walk_frame, idle_frame
            repaired = Image.new("RGBA", sheet.size)
            for index, frame in enumerate(frames):
                repaired.alpha_composite(frame, ((index % 4) * 192, (index // 4) * 192))
            repaired.save(path, optimize=True)
        helpers["write_animation"](frames, runtime, durations, repeat=action not in {"ready", "settle"})
        comparison = Image.new("RGBA", (384 * min(count, 4), 192), "#f5eddf")
        indices = sorted(set([0, count // 3, count * 2 // 3, count - 1]))
        for column, index in enumerate(indices):
            comparison.alpha_composite(before_frames[index], (column * 384, 0))
            comparison.alpha_composite(frames[index], (column * 384 + 192, 0))
        comparison.save(EVIDENCE / f"{action}-before-after.png")
        previews.append((action, comparison))
        summaries.append({
            "action": action, "frames": count, "alpha_preserved": True,
            "source_sheet": f"art/shiba-coat/before/{path.name}",
            "neck_reference": f"art/sprites/shiba-{action}-neck.png",
            "neck_reference_notes": "Generated visible front cloth and legal side knot/tail retained; no rear ring added",
            "neck_frames": mask_records,
        })
    (EVIDENCE / "report.json").write_text(json.dumps(summaries, indent=2), encoding="utf-8")
    print(json.dumps({"repaired_animations": len(summaries), "frames": sum(row["frames"] for row in summaries)}))


if __name__ == "__main__":
    repair_runtime()
