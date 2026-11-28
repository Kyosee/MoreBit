from pathlib import Path
import json
from PIL import Image, ImageChops

ART = Path(__file__).resolve().parent
runtime = ART.parent / "apps" / "client" / "src" / "static" / "art"
issues = []
for pet in ["cat", "rabbit", "shiba", "otter"]:
    for action in ["walk", "run", "ready", "settle"]:
        gif = runtime / f"{pet}-{action}.gif"
        sheet = ART / "sprites" / f"{pet}-{action}-sheet.png"
        if not gif.exists() or not sheet.exists():
            continue
        with Image.open(sheet) as source, Image.open(gif) as animation:
            source = source.convert("RGBA")
            for frame in range(animation.n_frames):
                animation.seek(frame)
                image = animation.convert("RGBA")
                cell = source.crop(((frame % 4) * 192, (frame // 4) * 192, (frame % 4 + 1) * 192, (frame // 4 + 1) * 192))
                difference = ImageChops.difference(image.getchannel("A"), cell.getchannel("A"))
                if difference.getbbox():
                    issues.append({"asset": gif.name, "frame": frame, "alpha_bounds": difference.getbbox(), "different_pixels": sum(value > 0 for value in difference.get_flattened_data())})
summary = {}
for issue in issues:
    summary.setdefault(issue["asset"], []).append(issue["different_pixels"])
print(json.dumps({key: {"frames": len(values), "pixels_min": min(values), "pixels_max": max(values)} for key, values in summary.items()}, indent=2))
with Image.open(ART / "sprites" / "cat-walk-sheet.png") as source, Image.open(runtime / "cat-walk.gif") as animation:
    source = source.convert("RGBA").crop((0, 0, 192, 192))
    image = animation.convert("RGBA")
    alpha_pairs = {}
    for before, after in zip(source.getchannel("A").get_flattened_data(), image.getchannel("A").get_flattened_data()):
        if before != after:
            key = f"{before}->{after}"
            alpha_pairs[key] = alpha_pairs.get(key, 0) + 1
    print(json.dumps({"cat_walk_first_alpha_pairs": alpha_pairs}))
