from pathlib import Path


ART = Path(__file__).resolve().parent
identities = {
    "cat": "Small chubby marmalade orange tabby cat, terracotta forehead/back/leg/tail stripes, cream muzzle/chest/belly, triangular ears, cocoa eyes, fluffy curved tail.",
    "rabbit": "Small chubby warm ivory LOP-EARED rabbit, long floppy ears hanging DOWN beside the face in every pose, peach inner ears/nose, tiny honey ear tips, cocoa eyes, cotton tail. Ears never upright.",
    "shiba": "Small chubby honey-tan shiba inu dog, ivory muzzle/chest/belly/eyebrow spots, cocoa eyes, pointed ears, curled tail. Clear muted SAGE GREEN triangular neckerchief in EVERY pose.",
    "otter": "Small chubby cocoa-brown river otter, cream oval muzzle/chin/belly, small round ears, dark little nose, cocoa eyes, fine whiskers, short paws and broad tapering otter tail.",
}
for pet, identity in identities.items():
    wardrobe = (
        "The dog's green neckerchief remains clearly visible in every frame."
        if pet == "shiba"
        else "Bare neck and chest covered entirely in natural fur. NO collar, NO neckerchief, NO scarf, NO fabric, NO green marks or green objects anywhere. Neck colors are only the animal's natural fur colors."
    )
    prompt = f"""Create a final production PIXEL-ART transition animation sheet for a cozy pet game.
Exactly FOUR columns and TWO rows, precisely EIGHT frames in a regular grid, read left to right then top to bottom.
One complete character centered in each equal-sized cell. Pure solid vivid magenta #FF00FF background.
No grid lines, no ground shadow, no floor, no text, no letters, no numbers, no watermark.
Handcrafted crisp low-resolution pixel art with square clusters, thin cocoa outlines, warm cream/honey/sage/terracotta/cocoa palette.
Identity: {identity}
Wardrobe: {wardrobe}
Same exact character, body proportions, markings, tail shape, palette and scale in every cell.
Generous empty margin, full ears/paws/tail within every cell. Feet share a fixed ground baseline.

EIGHT visibly different chronological phases of a small pet standing up and turning RIGHT to begin moving.
Frame 1: low relaxed seated/crouched pose, front three-quarter view facing slightly right, paws close.
Frame 2: lifts head and becomes alert, shoulders rise a little, body still low.
Frame 3: places both front paws firmly forward on the floor, weight shifts toward them.
Frame 4: pushes chest up with front paws, rear haunches begin rising.
Frame 5: all four legs extend into a low quadruped stand, shoulders turn toward the right.
Frame 6: head and chest turn farther right, rear feet adjust, spine becomes horizontal.
Frame 7: almost strict right-facing side view, four legs planted naturally under body, weight steadies.
Frame 8: strict SIDE PROFILE FACING RIGHT, naturally standing on all four paws, horizontal spine and belly, head on RIGHT, hindquarters/tail on LEFT, ready to walk.

This is a smooth one-way eight-frame bridge from relaxed front-right sitting to right-facing standing.
The animal changes posture and direction gradually by a small clear amount in each adjacent frame.
No biped walking, no extra limbs, no abrupt camera cut, no duplicate filler pose, no props.
"""
    suffix = "ready-8" if pet == "shiba" else "ready-clean-8"
    (ART / "prompts" / f"{pet}-{suffix}.txt").write_text(prompt, encoding="utf-8")
print("Prepared four eight-pose sit-to-right-stand transition prompts.")
