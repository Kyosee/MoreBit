"""Write the exact prompts used for the sixteen-pose companion animations."""

from pathlib import Path


ROOT = Path(__file__).resolve().parent
IDENTITIES = {
    "cat": (
        "A small round marmalade ORANGE TABBY CAT, with dark terracotta forehead "
        "and tail stripes, cream muzzle/chest/belly, short stubby paws, pointed ears, "
        "cocoa bead eyes and a curved fluffy striped tail to its right. No collar. "
        "The ears, forehead stripes, cream bib and tail markings stay identical."
    ),
    "rabbit": (
        "A small round warm ivory LOP-EARED RABBIT with long drooping ears hanging "
        "beside its cheeks, peach inner ears and nose, tiny honey-colored ear tips, "
        "cocoa bead eyes, a cream belly, stubby paws and a cotton tail on its right. "
        "The rabbit always has long floppy ears. No collar or clothing."
    ),
    "shiba": (
        "A small round honey-tan SHIBA INU DOG, with ivory muzzle/cheeks/chest/belly, "
        "pointy triangular ears with terracotta insides, a tiny black nose, cocoa "
        "eyes, stubby paws and a fluffy curled tail to its right. A MUTED SAGE GREEN "
        "triangular neckerchief is clearly visible around its neck in EVERY pose. "
        "The dog always has the same green neckerchief and ivory eyebrow spots."
    ),
    "otter": (
        "A small round river OTTER with soft cocoa-brown fur, warm cream oval "
        "muzzle/chin/belly, tiny rounded ears, small cocoa eyes with cream glints, "
        "a little dark nose, fine dark whiskers, little round paws and a broad "
        "tapering brown otter tail resting on its right. No collar or clothing. "
        "It must look like a river otter with a flat broad tail."
    ),
}

BASE = """Create a final production animation sprite sheet for the same cozy pixel-art virtual pet game.
ONE character only, repeated in exactly SIXTEEN genuinely different consecutive animation poses.
Perfectly regular FOUR columns by FOUR rows. Square overall canvas, sixteen equal square cells.
Read animation order left to right, top to bottom. Each complete character stays centered in its own cell.
Same character design, proportions, colors, lighting and camera angle in all sixteen frames.
Front-facing slight three-quarter view, feet on the same imaginary baseline in every cell, except the explicit jump.
Generous empty margins around every sprite. Keep every ear, tail and paw fully inside its cell.
Pure solid vivid magenta #FF00FF chroma-key background throughout. No ground, no shadows on the background,
no grid lines, no dividing borders. Flat clean background with no texture or gradients.
Handcrafted crisp low-resolution PIXEL ART, sharp square pixel clusters, clean one-pixel dark umber outlines.
Effective character height around 90 actual logical pixels, then nearest-neighbor enlarged.
Warm restrained cream, honey, terracotta, sage green and cocoa palette. Simple soft pixel highlights.
Same level of careful detail and scale in every frame, very readable at 80px mobile display size.
No labels, no text, no words, no letters, no numbers, no watermarks, no UI.
Do not duplicate one pose to fill cells. The motion must progress by a small visible amount between adjacent frames.
"""

ACTIONS = {
    "walk": [
        "side-facing to the right, body relaxed, near front paw just begins lifting and near hind paw is grounded",
        "near front paw lifts forward a little, far front paw starts pushing back, body inches upward",
        "near front paw reaches farther forward, near hind paw starts lifting, far feet support body",
        "near front paw reaches the frontmost step, near hind paw swings forward, tail moves back",
        "near front paw touches down ahead, body shifts forward, far front paw leaves ground",
        "near front paw bears weight, near hind paw reaches forward, shoulders slightly lower",
        "near hind paw touches down, far front paw swings ahead, body levels out",
        "near paws approach centered stance, far paws continue their forward step, tail centered",
        "far front paw reaches the frontmost position, near front paw starts pushing backward",
        "far front paw touches down, near hind paw pushes backward, body rises slightly",
        "far front paw bears weight, near front paw lifts behind, far hind paw swings forward",
        "near front paw starts swinging forward again, far hind paw reaches its frontmost point",
        "far hind paw touches down, near front paw advances, shoulders dip gently",
        "near front paw almost centered beneath chest, body levels, tail swings gently forward",
        "near front paw approaches next lift, far front paw pushes back, hind feet reposition",
        "almost the starting walking pose, near front paw ready to lift, body relaxed for seamless loop",
    ],
    "idle": [
        "relaxed upright seated pose, eyes open, chest at its resting position, tail relaxed",
        "begins inhaling, chest one small step higher, tail tip starts moving outward",
        "inhales further, chest a little rounder, ears slightly alert, tail tip further outward",
        "full gentle breath, chest highest, eyes attentive, tail at its outermost position",
        "begins exhaling, chest slightly lower, upper eyelids begin lowering",
        "eyelids half closed, chest relaxing, tail tip begins coming inward",
        "peaceful fully closed-eye blink, head very slightly lowered, tail centered",
        "eyelids reopening halfway, chest at resting height, tail tip moves slightly inward",
        "eyes fully open, head begins turning a little to the left, near ear twitches",
        "head turned slightly farther left, gaze follows, tail moving to inner side",
        "head reaches gentle left glance, near ear lifted slightly, tail innermost",
        "head begins returning toward front, near ear relaxing, soft little smile",
        "head front facing, begins a tiny tilt toward the right, tail returns toward center",
        "head tilted slightly farther right, one cheek rises, eyes softly curious",
        "head starts returning to upright, ears relaxing, tail tip moves to resting position",
        "almost back to original seated pose, eyes open, gentle breath ending, tail relaxed",
    ],
    "happy": [
        "sitting upright, sees something delightful, eyes brighten and mouth begins smiling",
        "smile widens, cheeks lift, shoulders rise slightly, paws still low",
        "front paws begin lifting from the floor, eyes pleasantly narrowed",
        "front paws reach belly height, happy mouth opens a little",
        "front paws lift to chest height, body extends upright, ears perk",
        "paws raised beside cheeks, broad delighted smile, tail begins rising",
        "crouches a little while keeping paws raised, preparing to hop",
        "pushes upward off the ground, feet just lifting, tail rising",
        "middle of a small upward happy hop, body higher, feet tucked, paws out",
        "top of the hop, highest body position, feet tucked, eyes smiling shut",
        "begins coming down, feet start extending, paws remain joyfully lifted",
        "feet touch down, body compresses softly, paws start lowering",
        "soft landing squish, paws at chest height, ears dip slightly",
        "sits upright again, paws lower toward belly, joyful small open smile",
        "paws come to rest, head tilts with contentment, tail begins relaxing",
        "settles into a happy seated smile, eyes curved softly, tail relaxed",
    ],
    "eat": [
        "sits upright and looks at the bowl with a curious expression",
        "gaze moves down into the bowl, nose tilts down slightly",
        "head starts leaning forward, shoulders follow, paws stay still",
        "head leans farther down toward the food, ears follow naturally",
        "nose reaches just above the food in the bowl",
        "takes the first little bite, muzzle slightly into the bowl",
        "head rises a little from the bowl, tiny bite held at the mouth",
        "chews once, cheeks gently rounded, eyes half closed",
        "chews again, eyes contentedly closed, muzzle slightly to one side",
        "swallows the bite, cheeks return to normal, head rises a little",
        "leans forward slightly for a second tiny bite, eyes looking down",
        "takes the second bite at the bowl, muzzle close to food",
        "lifts head with the second bite, eyes brighten",
        "chews happily upright, little cheeks full, paws relaxed",
        "licks lips with a tiny pink tongue, eyes relaxed and content",
        "contented satisfied seated pose, mouth closed with a soft smile",
    ],
}

for pet, identity in IDENTITIES.items():
    for action, phases in ACTIONS.items():
        action_note = {
            "walk": (
                "A smooth WALK CYCLE seen in SIDE VIEW, facing RIGHT. The character "
                "walks in place so the sprite can move around the game room. One full "
                "gentle stride cycle, four visible paws alternating naturally, no "
                "sliding feet. Same character identity and green scarf if dog. "
                "The rabbit uses a small natural soft hop stride. The otter waddles "
                "with its broad tapering tail following. No food bowl or other props."
            ),
            "idle": "A calm breathing, blinking, ear-twitch and tail-sway IDLE LOOP.",
            "happy": "A smooth HAPPY reaction with raised paws and one small soft hop. No food bowl in this animation.",
            "eat": (
                "A smooth EATING animation. A small cream ceramic bowl containing warm "
                "orange food pieces stays at precisely the same place in front of the "
                "character in EVERY frame. The bowl is a stable prop and never moves "
                "or disappears. Head motion is small and gentle."
            ),
        }[action]
        sequence = "\n".join(
            f"Cell {index + 1}: {phase}." for index, phase in enumerate(phases)
        )
        prompt = f"{BASE}\nCharacter identity: {identity}\nAnimation: {action_note}\n\n{sequence}\n"
        (ROOT / "prompts" / f"{pet}-{action}-16.txt").write_text(prompt, encoding="utf-8")

print("Prepared twelve animation prompts with sixteen authored poses each.")
