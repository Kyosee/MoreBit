"""Create a source-layer motion contact sheet without touching runtime files."""

from pathlib import Path
from PIL import Image


ART = Path(__file__).resolve().parent
runtime = ART.parent.parent / "apps" / "client" / "src" / "static" / "portrait"
layers = {name: Image.open(runtime / f"{name}.png").convert("RGBA") for name in ["tail", "body", "head-open", "worn-scarf"]}
preview = Image.new("RGBA", (996, 406), "#f8f0db")
for index, look in enumerate([-1, 0, 1]):
    scene = Image.new("RGBA", (332, 406))
    scene.alpha_composite(layers["tail"].rotate(look * 12, Image.Resampling.NEAREST, center=(232, 361)))
    scene.alpha_composite(layers["body"])
    rig = Image.new("RGBA", (332, 406))
    rig.alpha_composite(layers["worn-scarf"])
    rig.alpha_composite(layers["head-open"])
    rig = rig.rotate(-look * 4, Image.Resampling.NEAREST, center=(106, 207))
    scene.alpha_composite(rig, (look * 6, 0))
    preview.alpha_composite(scene, (index * 332, 0))
preview.save(ART / "worn-motion-check.png")
print("art/portrait/worn-motion-check.png")
