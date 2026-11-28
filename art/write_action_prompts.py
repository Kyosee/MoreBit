"""Prompts for shared animated props associated with expense categories."""

from pathlib import Path


ROOT = Path(__file__).resolve().parent
(ROOT / "prompts" / "behavior").mkdir(parents=True, exist_ok=True)
GROUPS = [
    (
        "coffee-meal",
        "A small warm cream ceramic cup of coffee on a sage-green saucer. The cup stays completely still, "
        "while two terracotta steam curls rise in eight visibly different phases, slowly stretching upward "
        "then separating into little wisps. Coffee surface subtly shimmers in warm brown pixels.",
        "A small cream breakfast bowl with warm orange porridge and a tiny honey-colored wooden spoon. "
        "Over eight consecutive phases the spoon rises from the bowl, lifts a little bite, tilts toward "
        "the viewer, then returns gently to the bowl. The bowl remains stationary.",
    ),
    (
        "grocery-exercise",
        "A small honey-woven grocery basket with a sage-green cloth. Over eight consecutive phases one "
        "orange carrot drops from just above the basket into it, the leafy green top bobs, the basket "
        "gently settles. Keep all pieces well within each cell.",
        "One cheerful terracotta-orange rubber exercise ball with cream curved stripe. Over eight "
        "consecutive phases the ball squashes down, stretches upward, rises, reaches the top of a small "
        "bounce, descends and squashes softly back down. Same ball and consistent scale.",
    ),
    (
        "shopping-music",
        "A small cream paper shopping bag with two short honey-colored handles and a sage-green leaf "
        "emblem. Over eight consecutive phases the bag gently swings right, through center, left and "
        "back to center, with handles and folds reacting naturally. No typography.",
        "A pair of small chunky cream-and-sage over-ear headphones with clear cocoa cushions. Over "
        "eight consecutive phases the headphones gently bob while two tiny terracotta musical notes "
        "bounce at alternating heights beside it. Keep notes inside each cell.",
    ),
    (
        "medicine-savings",
        "A small warm ivory first-aid pouch with a sage-green plus emblem and a terracotta zipper. Over "
        "eight consecutive phases the top slowly opens, a little cream bandage with honey center "
        "peeks out, the bandage gently dips back, and the pouch closes. No text.",
        "A little terracotta savings jar with a sage-green sprout emblem. Over eight consecutive "
        "phases one small bright gold coin appears above the slot, falls toward it, slips into the "
        "jar, and a tiny cream star glints once near the jar. No numbers or text.",
    ),
    (
        "reading-transit",
        "A small terracotta-red hardcover book with warm ivory pages and a sage leaf emblem. Over eight "
        "consecutive phases the front cover slowly opens, one ivory page lifts and turns from right "
        "to left, the book then gently closes. Keep every page inside the cell.",
        "A small honey-yellow city tram seen in friendly three-quarter view, cream windows, sage trim "
        "and two tiny cocoa wheels. Over eight consecutive phases it gently rocks on its suspension "
        "as the wheels turn, then settles. No route numbers or lettering.",
    ),
]

BASE = """Create a polished PRODUCTION PIXEL-ART animation sprite atlas.
Exactly FOUR columns and FOUR rows, sixteen equal square cells in a perfect regular grid.
Pure solid vivid magenta #FF00FF background in every cell. No background texture, no shadows on background.
No grid lines, no borders, no captions, no lettering, no numbers, no watermark.
Every object is completely within its own cell with generous empty margin.
Warm cozy palette of cream, honey wood, sage green, terracotta orange and cocoa outlines.
Handcrafted genuine crisp low-resolution pixel art with visible square pixel clusters.
Draw each object at about 70 logical pixels and enlarge with nearest-neighbor sharp pixel edges.
Consistent slight elevated front three-quarter camera, consistent scale and precise silhouette.
Each animation contains EIGHT genuinely different chronological poses, small smooth movement each step.
Do not use repeated copies to fill the cells. The images will be cropped and assembled into GIF animations.

First animation occupies the TOP TWO ROWS, all eight cells in row-major order:
{first}

Second animation occupies the BOTTOM TWO ROWS, all eight cells in row-major order:
{second}

Read each animation from left to right on its first row then left to right on its second row.
Keep the object's identity, outline thickness and palette consistent throughout all eight frames.
Only the two specified animated objects. No pets, people, decorative furniture or interface.
"""

for name, first, second in GROUPS:
    (ROOT / "prompts" / "behavior" / f"{name}.txt").write_text(
        BASE.format(first=first, second=second), encoding="utf-8"
    )

print("Prepared five shared action sheets with eight authored poses per action.")
