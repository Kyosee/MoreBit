"""Build complete per-animal inspection sheets directly from final runtime GIFs."""

from pathlib import Path
import json

from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT.parent.parent / "apps" / "client" / "src" / "static" / "art"
ACTIONS = ["idle", "happy", "eat", "walk", "ready", "settle"]
animals = json.loads((ROOT / "animals.json").read_text(encoding="utf-8"))
records = []
for animal in animals:
    rows = []
    action_data = {}
    for action in ACTIONS:
        path = OUTPUT / f"{animal['id']}-{action}.gif"
        with Image.open(path) as animation:
            frames = []
            durations = []
            loop = animation.info.get("loop")
            for index in range(animation.n_frames):
                animation.seek(index)
                frames.append(animation.convert("RGBA"))
                durations.append(animation.info["duration"])
        tile_size = 128
        panel = Image.new("RGB", (tile_size * 8, 24 + tile_size * ((len(frames) + 7) // 8)), "#f5eddf")
        draw = ImageDraw.Draw(panel)
        draw.text((4, 6), f"{animal['id']} {action}  {len(frames)} frames", fill="#49383d")
        for index, frame in enumerate(frames):
            resized = frame.resize((tile_size, tile_size), Image.Resampling.NEAREST)
            panel.paste(resized, ((index % 8) * tile_size, 24 + (index // 8) * tile_size), resized)
        rows.append(panel)
        action_data[action] = {
            "frames": len(frames),
            "duration_ms": sum(durations),
            "loop": loop,
            "bytes": path.stat().st_size,
        }
        if action in {"ready", "settle"}:
            assert loop is None and sum(durations) == 560
    review = Image.new("RGB", (1024, sum(row.height for row in rows)), "#f5eddf")
    y = 0
    for row in rows:
        review.paste(row, (0, y))
        y += row.height
    review.save(ROOT / animal["id"] / "final-review.png", optimize=True)
    records.append({"id": animal["id"], "actions": action_data})
(ROOT / "final-runtime-verification.json").write_text(json.dumps(records, indent=2), encoding="utf-8")
print(json.dumps({"animals": len(records), "actions": len(records) * 6, "review": "each animal final-review.png"}))
