from pathlib import Path


ART = Path(__file__).resolve().parent
JOBS = {
    "cat-groom": (
        "A small round marmalade orange tabby cat, dark terracotta forehead/back/tail stripes, cream "
        "muzzle/chest/belly, pointed ears, cocoa eyes, little paws and fluffy curved tail.",
        "The cat calmly grooms its SIDE AND TAIL while seated, not washing its face. Sixteen small "
        "consecutive phases: looks toward its right flank; turns head farther; bends neck gently down; "
        "tiny tongue reaches the fur at its side; licks side once; lifts head slightly; bends toward "
        "tail; holds tail tip with one paw; tongue reaches tail tip; licks tail once; withdraws tongue; "
        "lets tail relax; turns head back forward; blinks contentedly; settles paws; returns to "
        "relaxed sitting. Same tabby stripes and cream bib stay clearly visible."
    ),
    "shiba-stretch": (
        "A small honey-tan shiba inu with ivory cheeks/muzzle/chest/belly and ivory eyebrow spots, "
        "pointed ears, cocoa eyes, black nose, curled tail and a muted SAGE GREEN triangular "
        "neckerchief clearly visible in every frame.",
        "The dog does a natural FOUR-LEGGED FRONT-PAW STRETCH, front three-quarter view facing right. "
        "Sixteen phases: relaxed standing; steps front paws slightly forward; lowers head; bends "
        "elbows; chest lowers; front paws slide gently forward; rump remains high; deepest puppy "
        "stretch with chest low and tail up; gently shifts weight left; gently shifts weight right; "
        "begins lifting chest; front paws pull back slightly; shoulders rise; neck straightens; "
        "settles all four paws under body; relaxed standing again. Horizontal quadruped posture, "
        "same green scarf in every frame, no sitting on hind legs."
    ),
    "rabbit-sniff": (
        "A small warm ivory lop-eared rabbit, long floppy ears hanging DOWN beside cheeks in "
        "every frame, peach inner ears and tiny nose, honey ear tips, cocoa eyes, round body, "
        "short paws and little cotton tail.",
        "The rabbit explores a tiny scent with its twitching nose while remaining in a low natural "
        "four-paw crouch, facing slightly right. Sixteen phases: relaxed crouch; nose lifts; nose "
        "twitches to left; nose twitches to right; head tilts a little down; leans forward; sniffs "
        "near ground; nose twitches again; one floppy ear swings out slightly; raises head a little; "
        "blinks softly; turns nose slightly right; takes a tiny front-paw step; sniffs once more; "
        "draws paw back; returns to relaxed crouch. Ears always remain floppy and down, never upright."
    ),
    "otter-groom": (
        "A small round cocoa-brown river otter, warm cream oval muzzle/chin/belly, rounded ears, "
        "cocoa eyes, dark little nose, fine whiskers, short round paws and broad tapering tail "
        "resting to its right. No clothing or collar.",
        "The otter gently RUBS AND CLEANS ITS PAWS while sitting upright. No pebble and no food. "
        "Sixteen phases: paws resting at belly; lifts both paws; brings them together; rubs right "
        "paw over left; rubs left paw over right; turns paws slightly; rubs paw pads together; "
        "brings paws near chin; eyes close contentedly; rubs once more; separates paws a little; "
        "looks down to inspect clean paws; wiggles tiny fingers; lowers paws to belly; smiles "
        "softly; settles into relaxed seated pose. Keep tail, belly oval and whiskers consistent."
    ),
}

BASE = """Final production animation sprite sheet for a cozy virtual pet savings game.
Exactly FOUR columns by FOUR rows, SIXTEEN equal square cells in a perfectly regular grid.
One complete character centered in each cell, generous empty margins, all ears/paws/tail visible.
Pure solid vivid magenta #FF00FF background, no ground shadow, no floor, no line, no labels.
Genuine crisp handcrafted PIXEL ART, sharp square clusters, thin dark cocoa outlines.
Warm limited cream/honey/sage/terracotta/cocoa palette, about 100 logical pixels per character.
Same character identity, palette, proportions, markings, camera and size across all sixteen cells.
Sixteen genuinely different chronological small movement phases, left to right then top to bottom.
Keep a common foot baseline except explicit tiny limb movement. Smooth progression, gentle small motion.
No repeated filler images, no UI, no words, no letters, no digits, no watermark.

Character: {identity}

Animation: {action}
"""
for name, (identity, action) in JOBS.items():
    (ART / "prompts" / f"{name}-16.txt").write_text(BASE.format(identity=identity, action=action), encoding="utf-8")
print("Prepared four independent idle-detail animation prompts.")
