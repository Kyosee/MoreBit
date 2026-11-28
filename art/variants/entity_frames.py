"""Locate complete authored animal components independently of a generated grid."""

import numpy as np
from PIL import Image
from scipy import ndimage


def components(image, remove_magenta):
    clean = remove_magenta(image)
    pixels = np.asarray(clean).copy()
    labels, _ = ndimage.label(pixels[:, :, 3] > 0, structure=np.ones((3, 3)))
    sizes = np.bincount(labels.ravel())
    sizes[0] = 0
    boxes = ndimage.find_objects(labels)
    threshold = max(250, int(sizes.max() * 0.13))
    bodies = []
    for label, bounds in enumerate(boxes, 1):
        if bounds is None or sizes[label] < threshold:
            continue
        top, bottom = bounds[0].start, bounds[0].stop
        left, right = bounds[1].start, bounds[1].stop
        if bottom - top < 45 or right - left < 35:
            continue
        bodies.append({"label": label, "bbox": (left, top, right, bottom)})
    bodies.sort(key=lambda body: (body["bbox"][1] + body["bbox"][3]) / 2)
    ordered_centers = sorted((body["bbox"][1] + body["bbox"][3]) / 2 for body in bodies)
    gaps = sorted(
        (ordered_centers[index] - ordered_centers[index - 1], index)
        for index in range(1, len(ordered_centers))
    )
    split_gap = image.height * 0.09
    if len(gaps) >= 2:
        gap_values = [value for value, _ in gaps]
        candidate = max(
            range(1, len(gap_values)),
            key=lambda index: gap_values[index] - gap_values[index - 1],
        )
        split_gap = (gap_values[candidate] + gap_values[candidate - 1]) / 2
    groups = []
    for body in bodies:
        cy = (body["bbox"][1] + body["bbox"][3]) / 2
        prior = groups[-1][-1] if groups else None
        prior_cy = (prior["bbox"][1] + prior["bbox"][3]) / 2 if prior else None
        if prior_cy is None or cy - prior_cy > split_gap:
            groups.append([body])
        else:
            groups[-1].append(body)
    for group in groups:
        group.sort(key=lambda body: body["bbox"][0])
    return clean, labels, sizes, boxes, groups


def body_image(clean, labels, sizes, boxes, body, include_bowl=False):
    label = body["label"]
    left, top, right, bottom = body["bbox"]
    keep = labels == label
    if include_bowl:
        for candidate, bounds in enumerate(boxes, 1):
            if bounds is None or candidate == label:
                continue
            cx = (bounds[1].start + bounds[1].stop) / 2
            cy = (bounds[0].start + bounds[0].stop) / 2
            if sizes[candidate] > sizes[label] * 0.012 and left - 15 <= cx <= right + 30 and top + (bottom - top) * 0.55 < cy < bottom + 25:
                keep |= labels == candidate
    rgba = np.asarray(clean).copy()
    rgba[~keep] = 0
    image = Image.fromarray(rgba)
    bounds = image.getbbox()
    crop = image.crop(bounds)
    # Generated floor marks are thin long runs below the real paws.
    data = np.asarray(crop).copy()
    alpha = data[:, :, 3] > 0
    opening = ndimage.binary_opening(alpha, structure=np.ones((1, max(12, crop.width // 4))))
    isolated_line = opening & ~np.roll(alpha, 3, axis=0)
    isolated_line[:crop.height * 4 // 5] = False
    data[isolated_line] = 0
    alpha = data[:, :, 3] > 0
    for y in range(max(0, crop.height * 4 // 5), crop.height):
        positions = np.flatnonzero(alpha[y])
        if len(positions) < crop.width * 0.85:
            continue
        if y + 1 < crop.height and np.count_nonzero(alpha[y + 1:min(crop.height, y + 5)]) > crop.width * 0.08:
            continue
        above = alpha[max(0, y - 4):y].any(axis=0)
        supported = ndimage.binary_dilation(above, iterations=2)
        data[y, ~supported] = 0
    cleaned = Image.fromarray(data)
    return cleaned.crop(cleaned.getbbox())


def extract(image, remove_magenta, include_bowl=False):
    clean, labels, sizes, boxes, groups = components(image, remove_magenta)
    frames = []
    for group in groups:
        frames.append([
            body_image(clean, labels, sizes, boxes, body, include_bowl)
            for body in group
        ])
    return frames
