"""Prepare generated TeleAPI artwork for the MoreBit client."""

from pathlib import Path
import json

from PIL import Image, ImageChops, ImageOps


ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "source"
OUTPUT = ROOT.parent / "apps" / "client" / "src" / "static" / "art"
OUTPUT.mkdir(parents=True, exist_ok=True)
SPRITES = ROOT / "sprites"
SPRITES.mkdir(parents=True, exist_ok=True)
NEAREST = Image.Resampling.NEAREST


def remove_magenta(image):
    image = image.convert("RGBA")
    pixels = []
    for red, green, blue, alpha in image.get_flattened_data():
        if min(red, blue) > 35 and min(red, blue) - green > 25:
            pixels.append((0, 0, 0, 0))
        else:
            pixels.append((red, green, blue, alpha))
    image.putdata(pixels)
    return image


def row_ranges(sheet, rows=4):
    alpha = remove_magenta(sheet).getchannel("A")
    counts = [
        sum(value > 0 for value in alpha.crop((0, y, alpha.width, y + 1)).get_flattened_data())
        for y in range(alpha.height)
    ]
    edges = [0]
    for division in range(1, rows):
        expected = round(alpha.height * division / rows)
        radius = round(alpha.height / rows * 0.3)
        candidates = range(max(0, expected - radius), min(alpha.height, expected + radius))
        edge = min(candidates, key=lambda y: (counts[y], abs(y - expected)))
        if counts[edge] > 8:
            raise ValueError(f"Sprite row {division} has no clean separator")
        edges.append(edge)
    edges.append(alpha.height)
    return list(zip(edges[:-1], edges[1:]))


def clean_ground_line(image):
    # A dark horizontal stripe can be the animal's belly or a planted paw.
    # Remove only detached thin components. Keep a line that touches the body.
    remaining = {
        (x, y) for y in range(image.height) for x in range(image.width)
        if image.getpixel((x, y))[3] > 0
    }
    while remaining:
        seed = remaining.pop()
        component = {seed}
        pending = [seed]
        while pending:
            x, y = pending.pop()
            for neighbor in [
                (x - 1, y - 1), (x, y - 1), (x + 1, y - 1),
                (x - 1, y), (x + 1, y),
                (x - 1, y + 1), (x, y + 1), (x + 1, y + 1),
            ]:
                if neighbor in remaining:
                    remaining.remove(neighbor)
                    component.add(neighbor)
                    pending.append(neighbor)
        left = min(x for x, _ in component)
        right = max(x for x, _ in component) + 1
        top = min(y for _, y in component)
        bottom = max(y for _, y in component) + 1
        thin = bottom - top <= max(3, image.height // 100)
        wide = right - left >= image.width * 0.35
        dark = all(
            max(image.getpixel(point)[:3]) < 210
            and sum(image.getpixel(point)[:3]) < 420
            for point in component
        )
        if thin and wide and dark and top > image.height * 0.55:
            for point in component:
                image.putpixel(point, (0, 0, 0, 0))
    return image


def sprite_cell(sheet, column, row, columns=4, ranges=None, clean_ground=False):
    width, height = sheet.size
    top, bottom = ranges[row] if ranges else (round(row * height / 3), round((row + 1) * height / 3))
    cell = remove_magenta(
        sheet.crop(
            (
                round(column * width / columns),
                top,
                round((column + 1) * width / columns),
                bottom,
            )
        )
    )
    return clean_ground_line(cell) if clean_ground else cell


def remove_small_fragments(image):
    alpha = image.getchannel("A")
    remaining = {
        (x, y) for y in range(image.height) for x in range(image.width)
        if alpha.getpixel((x, y)) > 127
    }
    components = []
    while remaining:
        seed = remaining.pop()
        component = {seed}
        pending = [seed]
        while pending:
            x, y = pending.pop()
            for neighbor in [(x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)]:
                if neighbor in remaining:
                    remaining.remove(neighbor)
                    component.add(neighbor)
                    pending.append(neighbor)
        components.append(component)
    if not components:
        return image
    largest = max(components, key=len)
    min_x = min(point[0] for point in largest)
    max_x = max(point[0] for point in largest)
    min_y = min(point[1] for point in largest)
    max_y = max(point[1] for point in largest)
    threshold = max(40, len(largest) * 0.01)
    for component in components:
        outside_main = all(
            x < min_x - 6 or x > max_x + 6 or y < min_y - 6 or y > max_y + 6
            for x, y in component
        )
        if len(component) < threshold or outside_main and len(component) < len(largest) * 0.1:
            for point in component:
                image.putpixel(point, (0, 0, 0, 0))
    return image


def fit_sprite(image, size=192, inset=12):
    bounds = image.getbbox()
    if not bounds:
        raise ValueError("Generated sprite has no visible pixels")
    cropped = image.crop(bounds)
    limit = size // 2 - inset // 2
    factor = min(limit / cropped.width, limit / cropped.height)
    cropped = cropped.resize(
        (max(1, round(cropped.width * factor)), max(1, round(cropped.height * factor))),
        NEAREST,
    )
    canvas = Image.new("RGBA", (size // 2, size // 2))
    canvas.alpha_composite(
        cropped,
        ((canvas.width - cropped.width) // 2, (canvas.height - cropped.height) // 2),
    )
    return canvas.resize((size, size), NEAREST).quantize(colors=64).convert("RGBA")


def make_room():
    path = SOURCE / "room.png"
    if not path.exists():
        return
    room = Image.open(path).convert("RGB")
    room = room.resize((328, 184), NEAREST).quantize(colors=128)
    room.resize((984, 552), NEAREST).save(OUTPUT / "room.png", optimize=True)


def make_logo():
    source = SOURCE / "morebit-logo.png"
    if not source.exists():
        return
    image = Image.open(source).convert("RGB")
    # The generated coin contains tiny lettering. Keep only its silhouette at icon scale.
    image = image.resize((96,96), Image.Resampling.BOX)
    pixels = []
    for i, (r,g,b) in enumerate(image.getdata()):
        x,y = i % 96, i // 96
        if 55 <= x <= 72 and 17 <= y <= 33 and r > g * 1.10 and g > b * 1.3:
            pixels.append((238,179,64))
        elif r < 93 and g < 145:
            pixels.append((19,68,57))
        elif r > 228 and g > 210:
            pixels.append((249,238,207))
        else:
            pixels.append((217,199,153) if r > 110 else (19,68,57))
    image.putdata(pixels)
    for filename, size in [("icon.png",512),("app-icon.png",192)]:
        image.resize((size,size),NEAREST).convert("RGBA").save(OUTPUT / filename,optimize=True)

def make_items():
    path = SOURCE / "items.png"
    if not path.exists():
        return
    sheet = Image.open(path)
    names = [
        "plant", "cushion", "lamp", "hotpot",
        "book", "ticket", "headphones", "computer",
        "travel", "app-icon", "bowl", "heart",
    ]
    for index, name in enumerate(names):
        image = fit_sprite(sprite_cell(sheet, index % 4, index // 4))
        image.save(OUTPUT / f"{name}.png", optimize=True)
    emblem = sprite_cell(sheet, 1, 2)
    emblem = emblem.crop(emblem.getbbox())
    factor = min(3, 448 // max(emblem.size))
    emblem = emblem.resize((emblem.width * factor, emblem.height * factor), NEAREST)
    icon = Image.new("RGBA", (512, 512), "#f7eed9")
    icon.alpha_composite(emblem, ((512 - emblem.width) // 2, (512 - emblem.height) // 2))
    icon.save(OUTPUT / "icon.png", optimize=True)


def make_initial_stills():
    for name in ["cat", "rabbit", "shiba"]:
        if (SOURCE / f"{name}-idle-16.png").exists():
            continue
        source = SOURCE / f"{name}.png"
        if not source.exists():
            continue
        sheet = Image.open(source)
        ranges = row_ranges(sheet, 4 if name == "shiba" else 3)
        frame = sprite_cell(sheet, 0, 0, ranges=ranges)
        fit_sprite(frame, 192).save(OUTPUT / f"{name}.png", optimize=True)
        for row, action in enumerate(["idle", "happy", "eat"]):
            if (SOURCE / f"{name}-{action}-16.png").exists():
                continue
            cells = [sprite_cell(sheet, column, row, ranges=ranges) for column in range(4)]
            frames = [fit_sprite(cell, 192) for cell in cells]
            write_animation(frames, OUTPUT / f"{name}-{action}.gif", [240] * 4)


def write_animation(frames, destination, durations, repeat=True):
    palette_source = Image.new("RGB", (frames[0].width * len(frames), frames[0].height))
    for index, frame in enumerate(frames):
        palette_source.paste(frame.convert("RGB"), (index * frame.width, 0))
    shared_palette = palette_source.quantize(colors=95, method=Image.Quantize.MEDIANCUT)
    palette = [0, 0, 0] + shared_palette.getpalette()[:765]
    gif_frames = []
    for frame in frames:
        paletted = frame.convert("RGB").quantize(palette=shared_palette, dither=Image.Dither.NONE)
        shifted = paletted.point(lambda value: value + 1)
        shifted.putpalette(palette)
        transparent = frame.getchannel("A").point(lambda alpha: 255 if alpha < 128 else 0)
        shifted.paste(0, mask=transparent)
        shifted.info.clear()
        shifted.info["transparency"] = 0
        gif_frames.append(shifted)
    repeat_options = {"loop": 0} if repeat else {}
    gif_frames[0].save(
        destination,
        save_all=True,
        append_images=gif_frames[1:],
        duration=durations,
        disposal=2,
        transparency=0,
        optimize=False,
        **repeat_options,
    )


def remove_shiba_scarf(name, frame):
    if name != "shiba":
        return frame
    from shiba_coat import bare_coat
    return bare_coat(frame)


def cat_side_proportions(cell):
    """Keep the side-view head closer to the companion's seated proportions."""
    cropped = cell.crop(cell.getbbox())
    width, height = cropped.size
    from PIL import ImageDraw
    head_mask = Image.new("L", cropped.size)
    ImageDraw.Draw(head_mask).polygon([
        (round(width * 0.65), round(height * 0.35)),
        (round(width * 0.70), 0),
        (width, 0),
        (width, round(height * 0.66)),
        (round(width * 0.79), round(height * 0.73)),
        (round(width * 0.70), round(height * 0.61)),
    ], fill=255)
    head = cropped.copy()
    head.putalpha(ImageChops.multiply(cropped.getchannel("A"), head_mask))
    body = cropped.copy()
    body.putalpha(ImageChops.multiply(cropped.getchannel("A"), ImageOps.invert(head_mask)))
    body = body.resize((round(width * 0.78), height), NEAREST)
    head_bounds = head.getbbox()
    head = head.crop(head_bounds)
    head = head.resize((round(head.width * 1.5), round(head.height * 1.5)), NEAREST)
    neck_x = width * 0.73
    neck_y = height * 0.66
    left = round(neck_x * 0.78 - (neck_x - head_bounds[0]) * 1.5)
    top = round(neck_y - (neck_y - head_bounds[1]) * 1.5)
    padding = max(0, -top)
    result = Image.new("RGBA", (max(body.width, left + head.width), height + padding))
    result.alpha_composite(body, (0, padding))
    result.alpha_composite(head, (left, top + padding))
    return result


def save_runtime_sheet(frames, path):
    atlas = Image.new("RGBA", (768, 192 * ((len(frames) + 3) // 4)))
    for index, frame in enumerate(frames):
        atlas.alpha_composite(frame, ((index % 4) * 192, (index // 4) * 192))
    atlas.save(path, optimize=True)
    return atlas


def make_detailed_pet(name, only_actions=None):
    sources = {}
    for action in ["idle", "happy", "eat", "walk", "play", "run", "groom", "stretch", "sniff"]:
        if only_actions is not None and action not in only_actions:
            continue
        source = SOURCE / f"{name}-{action}-16.png"
        if name == "rabbit" and action == "happy" and (SOURCE / "rabbit-happy-lop-16.png").exists():
            source = SOURCE / "rabbit-happy-lop-16.png"
        if name == "cat" and action == "walk" and (SOURCE / "cat-patrol-16.png").exists():
            source = SOURCE / "cat-patrol-16.png"
        if name == "rabbit" and action == "walk" and (SOURCE / "rabbit-explore-16.png").exists():
            source = SOURCE / "rabbit-explore-16.png"
        if source.exists():
            sheet = Image.open(source)
            rows = 5 if name == "shiba" and action in {"walk", "run"} else 4
            ranges = row_ranges(sheet, rows)
            sources[action] = [
                sprite_cell(sheet, index % 4, index // 4, ranges=ranges, clean_ground=action in {"walk", "run"})
                for index in range(rows * 4)
            ]
    if not sources:
        return
    for action, cells in sources.items():
        save_native_sheet(cells, f"{name}-{action}")
        if name == "cat" and action in {"walk", "run"}:
            cells = [cat_side_proportions(cell) for cell in cells]
        bounds = [cell.getbbox() for cell in cells]
        if any(bound is None for bound in bounds):
            raise ValueError(f"{name} contains an empty authored pose")
        max_width = max(bound[2] - bound[0] for bound in bounds)
        max_height = max(bound[3] - bound[1] for bound in bounds)
        side = action in {"walk", "run"} or action == "stretch"
        target_height = (76 if name == "cat" else 63) if side else 78
        target_width = 90 if name == "cat" and side else 84
        scale = min(target_width / max_width, target_height / max_height)
        frames = []
        clothed_frames = []
        for index, cell in enumerate(cells):
            cropped = cell.crop(cell.getbbox())
            cropped = cropped.resize(
                (max(1, round(cropped.width * scale)), max(1, round(cropped.height * scale))),
                NEAREST,
            )
            frame = Image.new("RGBA", (96, 96))
            baseline = 89
            if action == "happy":
                baseline -= [0, 0, 0, 0, 0, 0, 0, 2, 5, 7, 5, 2, 0, 0, 0, 0][index]
            if action == "walk" and name == "rabbit":
                baseline -= [0, 0, 2, 6, 9, 6, 0, 0, 0, 0, 0, 2, 7, 6, 0, 0][index]
            frame.alpha_composite(cropped, ((96 - cropped.width) // 2, baseline - cropped.height))
            clothed_frames.append(frame.resize((192, 192), NEAREST))
            frame = remove_shiba_scarf(name, frame)
            frames.append(frame.resize((192, 192), NEAREST))
        durations = {
            "idle": [250, 170, 170, 200, 170, 110, 110, 110, 170, 170, 170, 170, 170, 170, 170, 300],
            "happy": [130, 110, 100, 100, 100, 100, 90, 80, 80, 100, 80, 90, 100, 100, 120, 180],
            "eat": [220, 150, 130, 130, 130, 150, 130, 150, 150, 150, 130, 150, 150, 150, 180, 250],
            "walk": [90] * len(cells),
            "play": [180] * 16,
            "run": [60] * len(cells),
            "groom": [180] * len(cells),
            "stretch": [180] * len(cells),
            "sniff": [180] * len(cells),
        }[action]
        write_animation(frames, OUTPUT / f"{name}-{action}.gif", durations)
        atlas = save_runtime_sheet(frames, SPRITES / f"{name}-{action}-sheet.png")
        if name == "shiba":
            clothed_dir = ROOT / "shiba-coat" / "before"
            clothed_dir.mkdir(parents=True, exist_ok=True)
            save_runtime_sheet(clothed_frames, clothed_dir / f"shiba-{action}-sheet.png")
        preview = Image.new("RGB", atlas.size, "#f5eddf")
        preview.paste(atlas, mask=atlas.getchannel("A"))
        preview.save(ROOT / f"{name}-{action}-contact.png")
        if action == "idle":
            frames[0].save(OUTPUT / f"{name}.png", optimize=True)
        if action == "run" or name == "rabbit" and action == "walk":
            keyframes = {"takeoff": 2, "air": 4, "land": 6} if name == "rabbit" else {"takeoff": 3, "air": 6, "land": 9}
            for phase, index in keyframes.items():
                frames[index].save(SPRITES / f"{name}-{action}-{phase}.png", optimize=True)
                if name == "rabbit":
                    frames[index].save(OUTPUT / f"rabbit-jump-{phase}.png", optimize=True)
            if name == "rabbit" and action == "walk":
                jump_frames = frames[:8]
                write_animation(jump_frames, OUTPUT / "rabbit-jump.gif", [110, 90, 100, 120, 120, 110, 90, 160])
                jump_atlas = Image.new("RGBA", (768, 384))
                for index, frame in enumerate(jump_frames):
                    jump_atlas.alpha_composite(frame, ((index % 4) * 192, (index // 4) * 192))
                jump_atlas.save(SPRITES / "rabbit-jump-sheet.png", optimize=True)


def make_idle_variations():
    for name in ["cat", "otter"]:
        source = SOURCE / f"{name}-happy-16.png"
        if not source.exists():
            continue
        sheet = Image.open(source)
        ranges = row_ranges(sheet, 4)
        indices = [0, 1, 2, 3, 12, 13, 14, 15]
        cells = [sprite_cell(sheet, index % 4, index // 4, ranges=ranges) for index in indices]
        save_native_sheet(cells, f"{name}-idle-selected")
        bounds = [cell.getbbox() for cell in cells]
        scale = min(
            78 / max(bound[2] - bound[0] for bound in bounds),
            78 / max(bound[3] - bound[1] for bound in bounds),
        )
        frames = []
        for cell, bound in zip(cells, bounds):
            cropped = cell.crop(bound)
            cropped = cropped.resize(
                (max(1, round(cropped.width * scale)), max(1, round(cropped.height * scale))),
                NEAREST,
            )
            frame = Image.new("RGBA", (96, 96))
            frame.alpha_composite(cropped, ((96 - cropped.width) // 2, 89 - cropped.height))
            frame = remove_shiba_scarf(name, frame)
            frames.append(frame.resize((192, 192), NEAREST))
        write_animation(frames, OUTPUT / f"{name}-idle.gif", [300, 220, 220, 250, 250, 240, 240, 380])
        frames[0].save(OUTPUT / f"{name}.png", optimize=True)
        atlas = Image.new("RGBA", (768, 384))
        for index, frame in enumerate(frames):
            atlas.alpha_composite(frame, ((index % 4) * 192, (index // 4) * 192))
        atlas.save(SPRITES / f"{name}-idle-sheet.png", optimize=True)


def make_cat_play_variation():
    source = SOURCE / "cat-happy-16.png"
    if (SOURCE / "cat-play-16.png").exists() or not source.exists():
        return
    sheet = Image.open(source)
    ranges = row_ranges(sheet, 4)
    indices = [0, 1, 2, 3, 4, 5, 14, 15]
    cells = [sprite_cell(sheet, index % 4, index // 4, ranges=ranges) for index in indices]
    save_native_sheet(cells, "cat-play-selected")
    bounds = [cell.getbbox() for cell in cells]
    scale = min(
        78 / max(bound[2] - bound[0] for bound in bounds),
        78 / max(bound[3] - bound[1] for bound in bounds),
    )
    frames = []
    for cell, bound in zip(cells, bounds):
        cropped = cell.crop(bound)
        cropped = cropped.resize(
            (max(1, round(cropped.width * scale)), max(1, round(cropped.height * scale))),
            NEAREST,
        )
        frame = Image.new("RGBA", (96, 96))
        frame.alpha_composite(cropped, ((96 - cropped.width) // 2, 89 - cropped.height))
        frames.append(frame.resize((192, 192), NEAREST))
    write_animation(frames, OUTPUT / "cat-play.gif", [200] * 8)
    atlas = Image.new("RGBA", (768, 384))
    for index, frame in enumerate(frames):
        atlas.alpha_composite(frame, ((index % 4) * 192, (index // 4) * 192))
    atlas.save(SPRITES / "cat-play-sheet.png", optimize=True)


def make_rabbit_happy_selection():
    happy_source = SOURCE / "rabbit-happy-16.png"
    idle_source = SOURCE / "rabbit-idle-16.png"
    if not happy_source.exists() or not idle_source.exists():
        return
    happy = Image.open(happy_source)
    idle = Image.open(idle_source)
    happy_ranges = row_ranges(happy, 4)
    cells = [sprite_cell(happy, index % 4, index // 4, ranges=happy_ranges) for index in [6, 5, 8, 11, 12, 14, 15]]
    cells.append(sprite_cell(idle, 0, 0, ranges=row_ranges(idle, 4)))
    save_native_sheet(cells, "rabbit-happy-lop-selected")
    bounds = [cell.getbbox() for cell in cells]
    scale = min(
        78 / max(bound[2] - bound[0] for bound in bounds),
        78 / max(bound[3] - bound[1] for bound in bounds),
    )
    frames = []
    for index, (cell, bound) in enumerate(zip(cells, bounds)):
        cropped = cell.crop(bound)
        cropped = cropped.resize(
            (max(1, round(cropped.width * scale)), max(1, round(cropped.height * scale))),
            NEAREST,
        )
        frame = Image.new("RGBA", (96, 96))
        baseline = 82 if index == 2 else 89
        frame.alpha_composite(cropped, ((96 - cropped.width) // 2, baseline - cropped.height))
        frames.append(frame.resize((192, 192), NEAREST))
    write_animation(frames, OUTPUT / "rabbit-happy.gif", [180, 150, 160, 150, 170, 180, 200, 250])
    atlas = Image.new("RGBA", (768, 384))
    for index, frame in enumerate(frames):
        atlas.alpha_composite(frame, ((index % 4) * 192, (index // 4) * 192))
    atlas.save(SPRITES / "rabbit-happy-sheet.png", optimize=True)
    preview = Image.new("RGB", atlas.size, "#f5eddf")
    preview.paste(atlas, mask=atlas.getchannel("A"))
    preview.save(ROOT / "rabbit-happy-contact.png")


def make_transitions():
    for name in ["cat", "rabbit", "shiba", "otter"]:
        source = SOURCE / f"{name}-ready-8.png"
        if name != "shiba":
            source = SOURCE / f"{name}-ready-clean-8.png"
        if not source.exists():
            continue
        sheet = Image.open(source)
        ranges = row_ranges(sheet, 2)
        cells = [remove_small_fragments(sprite_cell(sheet, index % 4, index // 4, ranges=ranges)) for index in range(8)]
        save_native_sheet(cells, f"{name}-ready")
        bounds = [cell.getbbox() for cell in cells]
        with Image.open(SPRITES / f"{name}-idle-sheet.png") as idle:
            start = idle.convert("RGBA").crop((0, 0, 192, 192))
        with Image.open(SPRITES / f"{name}-walk-sheet.png") as walk:
            end = walk.convert("RGBA").crop((0, 0, 192, 192))
        heights = [bound[3] - bound[1] for bound in bounds]
        start_bounds, end_bounds = start.getbbox(), end.getbbox()
        scale_start = (start_bounds[3] - start_bounds[1]) / 2 / heights[0]
        scale_end = (end_bounds[3] - end_bounds[1]) / 2 / heights[-1]
        frames = []
        clothed_frames = []
        for index, (cell, bound) in enumerate(zip(cells, bounds)):
            progress = index / (len(cells) - 1)
            scale = min(84 / (bound[2] - bound[0]), scale_start * (1 - progress) + scale_end * progress)
            cropped = cell.crop(bound)
            cropped = cropped.resize(
                (max(1, round(cropped.width * scale)), max(1, round(cropped.height * scale))),
                NEAREST,
            )
            frame = Image.new("RGBA", (96, 96))
            frame.alpha_composite(cropped, ((96 - cropped.width) // 2, 89 - cropped.height))
            clothed_frames.append(frame.resize((192, 192), NEAREST))
            frame = remove_shiba_scarf(name, frame)
            frames.append(frame.resize((192, 192), NEAREST))
        frames = [start] + frames + [end]
        if name == "shiba":
            clothed_dir = ROOT / "shiba-coat" / "before"
            with Image.open(clothed_dir / "shiba-idle-sheet.png") as original_idle:
                original_start = original_idle.convert("RGBA").crop((0, 0, 192, 192))
            with Image.open(clothed_dir / "shiba-walk-sheet.png") as original_walk:
                original_end = original_walk.convert("RGBA").crop((0, 0, 192, 192))
            clothed_frames = [original_start] + clothed_frames + [original_end]
            save_runtime_sheet(clothed_frames, clothed_dir / "shiba-ready-sheet.png")
            save_runtime_sheet(list(reversed(clothed_frames)), clothed_dir / "shiba-settle-sheet.png")
        durations = [30] + [60] * 8 + [50]
        for action, sequence in [("ready", frames), ("settle", list(reversed(frames)))]:
            action_durations = durations if action == "ready" else list(reversed(durations))
            write_animation(sequence, OUTPUT / f"{name}-{action}.gif", action_durations, repeat=False)
            atlas = Image.new("RGBA", (768, 576))
            for index, frame in enumerate(sequence):
                atlas.alpha_composite(frame, ((index % 4) * 192, (index // 4) * 192))
            atlas.save(SPRITES / f"{name}-{action}-sheet.png", optimize=True)
            preview = Image.new("RGB", atlas.size, "#f5eddf")
            preview.paste(atlas, mask=atlas.getchannel("A"))
            preview.save(ROOT / f"{name}-{action}-contact.png")
        (ROOT / "native-frames" / f"{name}-ready" / "assembly.json").write_text(json.dumps({
            "generated_source": f"art/source/{source.name}",
            "generated_author_frames": 8,
            "runtime_frames": 10,
            "added_start": f"{name}-idle.gif frame 0",
            "added_end": f"{name}-walk.gif frame 0",
            "ready_durations_ms": durations,
            "settle": "same ten runtime frames in exact reverse order with reversed durations",
            "total_duration_ms": 560,
            "repeat": False,
            "facing_end": "right",
        }, indent=2), encoding="utf-8")


def make_actions():
    groups = {
        "petcare-chores": ["petcare", "chores"],
        "bills-travel": ["bills", "travel"],
        "coffee-meal": ["coffee", "meal"],
        "grocery-exercise": ["grocery", "exercise"],
        "shopping-music": ["shopping", "music"],
        "medicine-savings": ["medicine", "savings"],
        "reading-transit": ["reading", "transit"],
    }
    for group, names in groups.items():
        source = SOURCE / f"actions-{group}.png"
        if not source.exists():
            continue
        sheet = Image.open(source)
        ranges = row_ranges(sheet, 4)
        columns = 6 if group == "coffee-meal" else 4
        frames_per_action = columns * 2
        cells = [
            sprite_cell(sheet, index % columns, index // columns, columns=columns, ranges=ranges)
            for index in range(columns * 4)
        ]
        for action_index, name in enumerate(names):
            action_cells = cells[action_index * frames_per_action:(action_index + 1) * frames_per_action]
            save_native_sheet(action_cells, f"action-{name}")
            bounds = [cell.getbbox() for cell in action_cells]
            if any(bound is None for bound in bounds):
                raise ValueError(f"action-{name} contains an empty frame")
            scale = min(
                46 / max(bound[2] - bound[0] for bound in bounds),
                46 / max(bound[3] - bound[1] for bound in bounds),
            )
            frames = []
            for index, (cell, bound) in enumerate(zip(action_cells, bounds)):
                cropped = cell.crop(bound)
                cropped = cropped.resize(
                    (max(1, round(cropped.width * scale)), max(1, round(cropped.height * scale))),
                    NEAREST,
                )
                frame = Image.new("RGBA", (64, 64))
                baseline = 56
                if name == "exercise":
                    baseline += [0, 0, -7, -12, -5, 0, -10, -1][index]
                frame.alpha_composite(cropped, ((64 - cropped.width) // 2, baseline - cropped.height))
                frames.append(frame.resize((128, 128), NEAREST))
            frames[0].save(OUTPUT / f"action-{name}.png", optimize=True)
            write_animation(frames, OUTPUT / f"action-{name}.gif", [160] * len(frames))
            atlas = Image.new("RGBA", (512, 128 * ((len(frames) + 3) // 4)))
            for index, frame in enumerate(frames):
                atlas.alpha_composite(frame, ((index % 4) * 128, (index // 4) * 128))
            atlas.save(SPRITES / f"action-{name}-sheet.png", optimize=True)


def save_native_sheet(cells, name):
    native_dir = ROOT / "native-frames" / name
    native_dir.mkdir(parents=True, exist_ok=True)
    width = max(cell.width for cell in cells)
    height = max(cell.height for cell in cells)
    atlas = Image.new("RGBA", (width * 4, height * ((len(cells) + 3) // 4)))
    dimensions = []
    for index, cell in enumerate(cells):
        bounds = cell.getbbox()
        if bounds is None:
            raise ValueError(f"{name} native cell {index + 1} is empty")
        cell.save(native_dir / f"{index + 1:02}.png", optimize=True)
        atlas.alpha_composite(cell, ((index % 4) * width, (index // 4) * height))
        dimensions.append({"frame": index + 1, "canvas": list(cell.size), "visible": [bounds[2] - bounds[0], bounds[3] - bounds[1]]})
    atlas.save(SPRITES / f"{name}-native-sheet.png", optimize=True)
    (native_dir / "dimensions.json").write_text(json.dumps(dimensions, indent=2), encoding="utf-8")


def verify():
    report = []
    owned_static = {
        "room.png", "plant.png", "cushion.png", "lamp.png", "hotpot.png", "book.png",
        "ticket.png", "headphones.png", "computer.png", "travel.png", "app-icon.png",
        "icon.png", "bowl.png", "heart.png",
    }
    owned_actions = {
        "coffee", "meal", "grocery", "exercise", "shopping",
        "music", "medicine", "savings", "reading", "transit",
    }
    for path in sorted(OUTPUT.iterdir()):
        if path.suffix not in {".png", ".gif"}:
            continue
        stem = path.stem
        pet = stem.partition("-")[0]
        owned_action = stem.startswith("action-") and stem.removeprefix("action-") in owned_actions
        if path.name not in owned_static and pet not in {"cat", "rabbit", "shiba", "otter"} and not owned_action:
            continue
        with Image.open(path) as image:
            record = {
                "file": path.name,
                "size": list(image.size),
                "bytes": path.stat().st_size,
                "frames": getattr(image, "n_frames", 1),
            }
            if path.suffix == ".gif":
                first = image.convert("RGBA")
                first_alpha = first.getchannel("A")
                record["transparent_border"] = (
                    first_alpha.getpixel((0, 0)) == 0
                    and first_alpha.getpixel((image.width - 1, image.height - 1)) == 0
                )
                assert record["transparent_border"], f"{path.name} needs transparent margins"
            if path.suffix == ".gif":
                pet, _, action = path.stem.partition("-")
                detailed = (
                    (SOURCE / f"{pet}-{action}-16.png").exists()
                    or path.stem == "cat-walk" and (SOURCE / "cat-patrol-16.png").exists()
                    or path.stem == "rabbit-walk" and (SOURCE / "rabbit-explore-16.png").exists()
                )
                expected = (
                    12 if path.stem in {"action-coffee", "action-meal"}
                    else 8 if path.name.startswith("action-")
                    else 8 if path.stem in {"cat-idle", "otter-idle", "cat-play"}
                    else 8 if path.stem == "rabbit-happy"
                    else 20 if path.stem == "shiba-walk"
                    else 20 if path.stem == "shiba-run"
                    else 8 if path.stem == "rabbit-jump"
                    else 10 if action in {"ready", "settle"}
                    else 16 if path.stem == "cat-walk" and (ROOT / "native-frames" / "cat-walk-derived" / "derivation.json").exists()
                    else 16 if detailed else 4
                )
                record["source_frames"] = expected
                assert image.n_frames == expected, f"{path.name} must contain {expected} real poses"
                distinct = []
                total_duration = 0
                for index in range(image.n_frames):
                    image.seek(index)
                    total_duration += image.info["duration"]
                    frame = image.convert("RGBA")
                    if not any(ImageChops.difference(frame, prior).convert("RGB").getbbox() is None for prior in distinct):
                        distinct.append(frame.copy())
                record["distinct_frames"] = len(distinct)
                record["duration_ms"] = total_duration
                if action in {"ready", "settle"}:
                    assert total_duration == 560
                    assert "loop" not in image.info, f"{path.name} must play once"
                    record["play_once"] = True
                first = distinct[0].convert("RGB")
                last = distinct[-1].convert("RGB")
                difference = ImageChops.difference(first, last)
                changed = sum(any(pixel) for pixel in difference.get_flattened_data())
                record["loop_changed_fraction"] = round(changed / (image.width * image.height), 4)
                assert len(distinct) >= expected - 2, f"{path.name} has insufficient animation"
                assert path.stat().st_size < 250_000, f"{path.name} is oversized for mobile"
            elif path.name not in {"room.png", "icon.png", "app-icon.png"}:
                rgba = image.convert("RGBA")
                assert rgba.getpixel((0, 0))[3] == 0, f"{path.name} needs transparent margins"
                record["alpha_bounds"] = list(rgba.getbbox())
            report.append(record)
    (ROOT / "asset-verification.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(json.dumps({
        "files": len(report),
        "total_bytes": sum(record["bytes"] for record in report),
        "animated_files": sum(record["frames"] > 1 for record in report),
        "report": "art/asset-verification.json",
    }, ensure_ascii=False))


if __name__ == "__main__":
    make_room()
    make_items()
    make_logo()
    make_initial_stills()
    for pet in ["cat", "rabbit", "shiba", "otter"]:
        make_detailed_pet(pet)
    make_idle_variations()
    make_cat_play_variation()
    make_rabbit_happy_selection()
    make_transitions()
    make_actions()
    verify()
