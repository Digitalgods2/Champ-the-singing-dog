"""gen_icon.py -- build the desktop app icon from Champ's own art.

Renders a head-and-shoulders crop of the sprite rig at supersampled resolution
and drops it onto a rounded arcade badge, then writes:

    build/icon.png   1024x1024, used for macOS/Linux and as the source
                     electron-builder converts from
    build/icon.ico   multi-size Windows icon (16..256)

The badge matters more than it sounds: at 32px in the taskbar the sprite alone
is an unreadable smudge, but a coloured badge with a light shape on it stays
recognisable.

    python tools/gen_icon.py
"""
from __future__ import annotations

import math
import os
import sys

from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import art_champ  # noqa: E402

OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "build")
SIZE = 1024
ICO_SIZES = [16, 24, 32, 48, 64, 128, 256]

DARK = (14, 9, 26)
MID = (58, 26, 92)
GOLD = (255, 210, 30)
ORANGE = (255, 122, 24)


def champ() -> Image.Image:
    """Champ mid-bark, whole, at full supersampled resolution.

    The complete sprite is used rather than a head crop: any box drawn through
    the rig cuts the body on a straight line, and that hard edge reads as a
    rendering glitch once the icon is scaled down.
    """
    c = art_champ.draw_champ(
        legs=(-14, 10, 16, -8, -18, 12, 20, -10),
        ear=(104, 34),
        eyes="open",
        brows="raised",
        mouth="bark",
        head_rot=-7,
        head_dy=-3,
        nose_glow=0.6,
    )
    bbox = c.img.getbbox()
    return c.img.crop(bbox) if bbox else c.img


def badge() -> Image.Image:
    """Rounded square with a radial glow, in the game's marquee colours."""
    img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    grad = Image.new("RGBA", (SIZE, SIZE), DARK + (255,))
    px = grad.load()
    cx = cy = SIZE / 2
    far = SIZE * 0.72
    for y in range(SIZE):
        for x in range(0, SIZE, 2):          # every other column, then smoothed
            d = min(1.0, math.hypot(x - cx, y - cy) / far)
            t = (1.0 - d) ** 1.6
            col = (
                int(DARK[0] + (MID[0] - DARK[0]) * t),
                int(DARK[1] + (MID[1] - DARK[1]) * t),
                int(DARK[2] + (MID[2] - DARK[2]) * t),
                255,
            )
            px[x, y] = col
            if x + 1 < SIZE:
                px[x + 1, y] = col
    grad = grad.filter(ImageFilter.GaussianBlur(2))

    mask = Image.new("L", (SIZE, SIZE), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        [8, 8, SIZE - 9, SIZE - 9], radius=int(SIZE * 0.22), fill=255
    )
    img.paste(grad, (0, 0), mask)

    ring = ImageDraw.Draw(img)
    ring.rounded_rectangle(
        [8, 8, SIZE - 9, SIZE - 9], radius=int(SIZE * 0.22),
        outline=GOLD + (255,), width=14
    )
    ring.rounded_rectangle(
        [30, 30, SIZE - 31, SIZE - 31], radius=int(SIZE * 0.19),
        outline=ORANGE + (90,), width=4
    )
    return img


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)

    icon = badge()
    head = champ()

    # Fit the sprite into the badge with room for the ring.
    inner = int(SIZE * 0.72)
    scale = min(inner / head.width, inner / head.height)
    w, h = int(head.width * scale), int(head.height * scale)
    head = head.resize((w, h), Image.LANCZOS)

    # A soft dark drop so the white coat separates from the purple field.
    shadow = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    sil = Image.new("RGBA", head.size, (0, 0, 0, 170))
    ox, oy = (SIZE - w) // 2, (SIZE - h) // 2 + int(SIZE * 0.02)
    shadow.paste(sil, (ox, oy + 14), head)
    shadow = shadow.filter(ImageFilter.GaussianBlur(18))
    icon = Image.alpha_composite(icon, shadow)

    icon.paste(head, (ox, oy), head)

    png = os.path.join(OUT_DIR, "icon.png")
    ico = os.path.join(OUT_DIR, "icon.ico")
    icon.save(png)
    icon.save(ico, sizes=[(s, s) for s in ICO_SIZES])

    print("wrote " + png + "  (%dx%d)" % icon.size)
    print("wrote " + ico + "  sizes " + ",".join(str(s) for s in ICO_SIZES))


if __name__ == "__main__":
    main()
