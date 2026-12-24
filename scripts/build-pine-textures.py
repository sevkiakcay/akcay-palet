"""Builds the pine board atlas for the 3D pallet from one photo of six boards.

    python3 scripts/build-pine-textures.py boards.jpg public/textures

Writes pine-boards.webp (colour) and pine-boards-data.webp (R = height, G = roughness):
six boards of 2048 x 192 px, stacked, without the gaps between them.
"""
import sys
import numpy as np
from PIL import Image, ImageFilter

src, out = sys.argv[1], sys.argv[2]
photo = Image.open(src).convert("RGB")
ROWS, W, H = 6, 2048, 192
pitch = photo.height / ROWS
rng = np.random.default_rng(45)


def blur(a, rx, ry):
    """Separable box blur, wide along the grain."""
    for axis, r in ((1, rx), (0, ry)):
        if r:
            k = np.ones(2 * r + 1) / (2 * r + 1)
            pad = [(0, 0), (0, 0)]
            pad[axis] = (r, r)
            a = np.apply_along_axis(lambda v: np.convolve(v, k, "valid"), axis, np.pad(a, pad, mode="reflect"))
    return a


colour, data = [], []
for i in range(ROWS):
    y = pitch * i
    strip = photo.crop((0, round(y + 4), photo.width, round(y + pitch - 4))).resize((W, H), Image.LANCZOS)
    strip = strip.filter(ImageFilter.UnsharpMask(1.6, 70, 2))
    rgb = np.asarray(strip, float)
    # Fine fibres the photo is too small to hold.
    fibre = blur(rng.normal(size=(H, W)), 22, 0)
    fibre /= fibre.std()
    rgb = rgb * (1 + 0.018 * fibre[..., None])
    lum = rgb @ [0.299, 0.587, 0.114]
    grain = np.clip((blur(lum, 24, 24) - lum) / 40, -1, 1)  # > 0: dark latewood and knots
    height = 128 + 46 * np.clip(grain, -0.6, 0.8) + 9 * fibre
    rough = 255 * (0.74 - 0.10 * np.clip(grain, 0, 1) + 0.018 * fibre)
    colour.append(rgb)
    data.append(np.dstack([height, rough, np.zeros_like(height)]))

for name, rows, q in (("pine-boards", colour, 86), ("pine-boards-data", data, 80)):
    Image.fromarray(np.clip(np.vstack(rows), 0, 255).astype("uint8")).save(f"{out}/{name}.webp", quality=q, method=6)
print("mean colour", np.vstack(colour).reshape(-1, 3).mean(0).round())
