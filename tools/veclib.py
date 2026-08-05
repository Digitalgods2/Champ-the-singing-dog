"""
veclib.py -- high-resolution vector drawing for the game's sprite pipeline.

Everything is drawn as smooth anti-aliased shapes: closed bezier paths, filled
with flat or gradient colour, stroked with a thick dark outline, then cel-shaded
with shadow and rim-light passes that are clipped to the shape they belong to.

Rendering is supersampled (default 4x) and downsampled with LANCZOS, which is
what gives clean curved edges instead of stair-stepping.

Requires: Pillow, numpy
"""

from __future__ import annotations

import math
from typing import Iterable, List, Optional, Sequence, Tuple, Union

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

Color = Union[str, Tuple[int, int, int], Tuple[int, int, int, int]]
Pt = Tuple[float, float]


# ---------------------------------------------------------------------------
# Colour
# ---------------------------------------------------------------------------

def rgb(c: Color) -> Tuple[int, int, int, int]:
    """Normalise any colour spec to RGBA."""
    if isinstance(c, str):
        h = c.lstrip("#")
        if len(h) == 3:
            h = "".join(ch * 2 for ch in h)
        if len(h) == 6:
            return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), 255)
        return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), int(h[6:8], 16))
    if len(c) == 3:
        return (c[0], c[1], c[2], 255)
    return tuple(c)  # type: ignore


def mix(a: Color, b: Color, t: float) -> Tuple[int, int, int, int]:
    """Linear blend between two colours."""
    ca, cb = rgb(a), rgb(b)
    return tuple(int(ca[i] + (cb[i] - ca[i]) * t) for i in range(4))  # type: ignore


def shade(c: Color, amount: float) -> Tuple[int, int, int, int]:
    """Darken (amount<0) or lighten (amount>0) a colour."""
    if amount < 0:
        return mix(c, (0, 0, 0, rgb(c)[3]), -amount)
    return mix(c, (255, 255, 255, rgb(c)[3]), amount)


def hue_shift(c: Color, deg: float, sat: float = 1.0, val: float = 1.0):
    """Rotate hue -- used to derive squirrel colour variants from one base."""
    import colorsys
    r, g, b, a = rgb(c)
    h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
    h = (h + deg / 360.0) % 1.0
    s = min(1.0, s * sat)
    v = min(1.0, v * val)
    r, g, b = colorsys.hsv_to_rgb(h, s, v)
    return (int(r * 255), int(g * 255), int(b * 255), a)


# ---------------------------------------------------------------------------
# Path building
# ---------------------------------------------------------------------------

def cubic(p0: Pt, p1: Pt, p2: Pt, p3: Pt, n: int = 20) -> List[Pt]:
    """Flatten a cubic bezier into line segments."""
    out = []
    for i in range(1, n + 1):
        t = i / n
        u = 1 - t
        x = (u ** 3) * p0[0] + 3 * (u ** 2) * t * p1[0] + 3 * u * (t ** 2) * p2[0] + (t ** 3) * p3[0]
        y = (u ** 3) * p0[1] + 3 * (u ** 2) * t * p1[1] + 3 * u * (t ** 2) * p2[1] + (t ** 3) * p3[1]
        out.append((x, y))
    return out


class Path:
    """Fluent closed-path builder. Coordinates are in sprite space."""

    def __init__(self, x: float = 0, y: float = 0):
        self.pts: List[Pt] = [(x, y)]

    def move(self, x: float, y: float) -> "Path":
        self.pts = [(x, y)]
        return self

    def line(self, x: float, y: float) -> "Path":
        self.pts.append((x, y))
        return self

    def curve(self, x1: float, y1: float, x2: float, y2: float,
              x: float, y: float, n: int = 20) -> "Path":
        self.pts.extend(cubic(self.pts[-1], (x1, y1), (x2, y2), (x, y), n))
        return self

    def arc_to(self, x: float, y: float, bulge: float = 0.5, n: int = 20) -> "Path":
        """Curve to (x, y) bulging perpendicular to the chord -- handy for
        organic limbs without hand-picking control points."""
        x0, y0 = self.pts[-1]
        mx, my = (x0 + x) / 2, (y0 + y) / 2
        dx, dy = x - x0, y - y0
        nx, ny = -dy, dx
        L = math.hypot(nx, ny) or 1
        nx, ny = nx / L, ny / L
        d = math.hypot(dx, dy) * bulge
        cx, cy = mx + nx * d, my + ny * d
        return self.curve(x0 + (cx - x0) * 0.66, y0 + (cy - y0) * 0.66,
                          x + (cx - x) * 0.66, y + (cy - y) * 0.66, x, y, n)

    def close(self) -> List[Pt]:
        return self.pts


def ellipse_pts(cx: float, cy: float, rx: float, ry: float,
                rot: float = 0.0, n: int = 64) -> List[Pt]:
    ca, sa = math.cos(rot), math.sin(rot)
    out = []
    for i in range(n):
        t = 2 * math.pi * i / n
        x, y = rx * math.cos(t), ry * math.sin(t)
        out.append((cx + x * ca - y * sa, cy + x * sa + y * ca))
    return out


def blob_pts(nodes: Sequence[Tuple[float, float, float]], n: int = 16) -> List[Pt]:
    """A smooth closed curve through `nodes` of (x, y, tension).

    Uses Catmull-Rom converted to cubic beziers -- lets a character shape be
    described by a handful of anchor points instead of control-point soup.
    """
    m = len(nodes)
    pts: List[Pt] = []
    for i in range(m):
        p0 = nodes[(i - 1) % m]
        p1 = nodes[i]
        p2 = nodes[(i + 1) % m]
        p3 = nodes[(i + 2) % m]
        t1 = p1[2] if len(p1) > 2 else 1.0
        t2 = p2[2] if len(p2) > 2 else 1.0
        c1 = (p1[0] + (p2[0] - p0[0]) / 6 * t1, p1[1] + (p2[1] - p0[1]) / 6 * t1)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6 * t2, p2[1] - (p3[1] - p1[1]) / 6 * t2)
        pts.extend(cubic((p1[0], p1[1]), c1, c2, (p2[0], p2[1]), n))
    return pts


def capsule_pts(x0: float, y0: float, x1: float, y1: float,
                r0: float, r1: Optional[float] = None, n: int = 24) -> List[Pt]:
    """A tapered capsule between two points -- the workhorse for limbs."""
    if r1 is None:
        r1 = r0
    dx, dy = x1 - x0, y1 - y0
    L = math.hypot(dx, dy) or 1
    ux, uy = dx / L, dy / L
    px, py = -uy, ux
    out = []
    for i in range(n + 1):
        a = math.pi * i / n
        out.append((x0 + px * r0 * math.cos(a) - ux * r0 * math.sin(a),
                    y0 + py * r0 * math.cos(a) - uy * r0 * math.sin(a)))
    for i in range(n + 1):
        a = math.pi * i / n
        out.append((x1 - px * r1 * math.cos(a) + ux * r1 * math.sin(a),
                    y1 - py * r1 * math.cos(a) + uy * r1 * math.sin(a)))
    return out


def transform(pts: Sequence[Pt], dx: float = 0, dy: float = 0,
              sx: float = 1, sy: float = 1, rot: float = 0,
              ox: float = 0, oy: float = 0) -> List[Pt]:
    """Scale/rotate about (ox, oy), then translate."""
    ca, sa = math.cos(rot), math.sin(rot)
    out = []
    for (x, y) in pts:
        x, y = (x - ox) * sx, (y - oy) * sy
        out.append((ox + x * ca - y * sa + dx, oy + x * sa + y * ca + dy))
    return out


# ---------------------------------------------------------------------------
# Canvas
# ---------------------------------------------------------------------------


class Canvas:
    """A supersampled RGBA drawing surface.

    All coordinates are given in final sprite space; the canvas multiplies them
    by the supersample factor internally.
    """

    def __init__(self, w: int, h: int, ss: int = 4):
        self.w, self.h, self.ss = w, h, ss
        self.img = Image.new("RGBA", (w * ss, h * ss), (0, 0, 0, 0))

    # -- internal helpers ---------------------------------------------------

    def _s(self, pts: Sequence[Pt]) -> List[Tuple[float, float]]:
        k = self.ss
        return [(x * k, y * k) for (x, y) in pts]

    def _mask(self, pts: Sequence[Pt]) -> Image.Image:
        m = Image.new("L", self.img.size, 0)
        ImageDraw.Draw(m).polygon(self._s(pts), fill=255)
        return m

    def _stroke_mask(self, pts: Sequence[Pt], width: float, closed: bool = True) -> Image.Image:
        m = Image.new("L", self.img.size, 0)
        d = ImageDraw.Draw(m)
        sp = self._s(pts)
        if closed:
            sp = sp + [sp[0]]
        w = max(1, int(round(width * self.ss)))
        d.line(sp, fill=255, width=w, joint="curve")
        # round the joins/caps that ImageDraw leaves square
        r = w / 2
        for (x, y) in sp:
            d.ellipse([x - r, y - r, x + r, y + r], fill=255)
        return m

    def _paste(self, color: Color, mask: Image.Image) -> None:
        layer = Image.new("RGBA", self.img.size, rgb(color))
        self.img = Image.composite(layer, self.img, mask)

    # -- public drawing -----------------------------------------------------

    def fill(self, pts: Sequence[Pt], color: Color) -> Image.Image:
        m = self._mask(pts)
        self._paste(color, m)
        return m

    def stroke(self, pts: Sequence[Pt], color: Color, width: float,
               closed: bool = True) -> None:
        self._paste(color, self._stroke_mask(pts, width, closed))

    def gradient_fill(self, pts: Sequence[Pt], top: Color, bottom: Color,
                      horizontal: bool = False) -> Image.Image:
        """Fill a shape with a linear gradient across its bounding box."""
        m = self._mask(pts)
        bbox = m.getbbox()
        if bbox is None:
            return m
        x0, y0, x1, y1 = bbox
        n = (x1 - x0) if horizontal else (y1 - y0)
        n = max(n, 1)
        ramp = np.linspace(0, 1, n)[:, None]
        ca, cb = np.array(rgb(top), float), np.array(rgb(bottom), float)
        line = (ca + (cb - ca) * ramp).astype(np.uint8)
        if horizontal:
            arr = np.repeat(line[None, :, :], y1 - y0, axis=0)
        else:
            arr = np.repeat(line[:, None, :], x1 - x0, axis=1)
        grad = Image.new("RGBA", self.img.size, rgb(top))
        grad.paste(Image.fromarray(arr, "RGBA"), (x0, y0))
        self.img = Image.composite(grad, self.img, m)
        return m

    def part(self, pts: Sequence[Pt], fill: Color,
             outline: Optional[Color] = "#120c1c", width: float = 3.0,
             top: Optional[Color] = None) -> Image.Image:
        """Fill + outline in one call. Returns the fill mask for later clipping."""
        if top is not None:
            m = self.gradient_fill(pts, top, fill)
        else:
            m = self.fill(pts, fill)
        if outline is not None and width > 0:
            self.stroke(pts, outline, width)
        return m

    # -- cel shading --------------------------------------------------------

    def clip_shade(self, base_mask: Image.Image, pts: Sequence[Pt],
                   color: Color, alpha: float = 1.0, blur: float = 0.0) -> None:
        """Paint `pts` but only where `base_mask` is set -- a shadow or
        highlight that cannot leak outside the body part it belongs to."""
        m = ImageChops.multiply(base_mask, self._mask(pts))
        if blur > 0:
            m = m.filter(ImageFilter.GaussianBlur(blur * self.ss))
        if alpha < 1.0:
            m = m.point(lambda v: int(v * alpha))
        self._paste(color, m)

    def rim_light(self, base_mask: Image.Image, color: Color,
                  dx: float = -2.0, dy: float = -2.0, alpha: float = 0.85) -> None:
        """A light edge on one side of a part, for the glossy arcade look."""
        k = self.ss
        shifted = ImageChops.offset(base_mask, int(dx * k), int(dy * k))
        edge = ImageChops.subtract(base_mask, shifted)
        edge = edge.filter(ImageFilter.GaussianBlur(0.6 * k))
        edge = ImageChops.multiply(edge, base_mask)
        if alpha < 1.0:
            edge = edge.point(lambda v: int(v * alpha))
        self._paste(color, edge)

    def inner_shadow(self, base_mask: Image.Image, color: Color,
                     dx: float = 2.0, dy: float = 3.0, alpha: float = 0.5) -> None:
        k = self.ss
        shifted = ImageChops.offset(base_mask, int(dx * k), int(dy * k))
        edge = ImageChops.subtract(base_mask, shifted)
        edge = edge.filter(ImageFilter.GaussianBlur(1.2 * k))
        edge = ImageChops.multiply(edge, base_mask)
        if alpha < 1.0:
            edge = edge.point(lambda v: int(v * alpha))
        self._paste(color, edge)

    def glow(self, pts: Sequence[Pt], color: Color, radius: float = 6.0,
             alpha: float = 0.7) -> None:
        """Additive-ish outer glow, used for cheese, gas clouds and the nose."""
        m = self._mask(pts).filter(ImageFilter.GaussianBlur(radius * self.ss))
        m = m.point(lambda v: int(v * alpha))
        layer = Image.new("RGBA", self.img.size, rgb(color))
        self.img = Image.alpha_composite(
            Image.composite(layer, Image.new("RGBA", self.img.size, (0, 0, 0, 0)), m),
            self.img,
        )

    # -- compositing --------------------------------------------------------

    def paste_canvas(self, other: "Canvas", dx: float = 0, dy: float = 0) -> None:
        k = self.ss
        self.img.alpha_composite(other.img, (int(dx * k), int(dy * k)))

    def image(self) -> Image.Image:
        """Downsample to final resolution."""
        return self.img.resize((self.w, self.h), Image.LANCZOS)

    def save(self, path: str) -> None:
        self.image().save(path)


# ---------------------------------------------------------------------------
# Sheet packing
# ---------------------------------------------------------------------------


class Sheet:
    """Packs finished frames into one PNG plus a JSON manifest."""

    def __init__(self, name: str, max_width: int = 4096, padding: int = 2):
        self.name = name
        self.max_width = max_width
        self.padding = padding
        self.frames: List[Tuple[str, Image.Image, dict]] = []

    def add(self, name: str, img: Image.Image, **meta) -> "Sheet":
        if any(n == name for n, _, _ in self.frames):
            raise ValueError(f"sheet {self.name}: duplicate frame {name!r}")
        self.frames.append((name, img, meta))
        return self

    def pack(self):
        pad = self.padding
        shelves, cur = [], None
        for name, img, meta in self.frames:
            w, h = img.width + pad, img.height + pad
            if cur is None or cur["x"] + w > self.max_width:
                cur = {"x": pad, "y": 0, "h": 0, "items": []}
                shelves.append(cur)
            cur["items"].append((name, img, meta, cur["x"]))
            cur["x"] += w
            cur["h"] = max(cur["h"], h)
        y = pad
        for sh in shelves:
            sh["y"] = y
            y += sh["h"]
        W = max((sh["x"] for sh in shelves), default=pad) + pad
        H = y + pad
        sheet = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        manifest = {"image": f"{self.name}.png", "w": W, "h": H, "frames": {}}
        for sh in shelves:
            for name, img, meta, x in sh["items"]:
                sheet.alpha_composite(img, (x, sh["y"]))
                e = {"x": x, "y": sh["y"], "w": img.width, "h": img.height}
                e.update(meta)
                manifest["frames"][name] = e
        return sheet, manifest

    def save(self, out_dir: str):
        import json, os
        img, manifest = self.pack()
        os.makedirs(out_dir, exist_ok=True)
        img.save(os.path.join(out_dir, f"{self.name}.png"))
        with open(os.path.join(out_dir, f"{self.name}.json"), "w", encoding="utf-8") as f:
            json.dump(manifest, f, indent=1, sort_keys=True)
        return manifest


def contact_sheet(items: Sequence[Tuple[str, Image.Image]], cols: int = 6,
                  bg=(14, 10, 22, 255), pad: int = 8) -> Image.Image:
    if not items:
        return Image.new("RGBA", (16, 16), bg)
    cw = max(i.width for _, i in items) + pad
    ch = max(i.height for _, i in items) + pad
    rows = (len(items) + cols - 1) // cols
    out = Image.new("RGBA", (cw * cols, ch * rows), bg)
    for i, (_, im) in enumerate(items):
        x = (i % cols) * cw + (cw - im.width) // 2
        y = (i // cols) * ch + (ch - im.height) // 2
        out.alpha_composite(im, (x, y))
    return out


def tapered_pts(spine: Sequence[Pt], radii: Sequence[float], cap: int = 12) -> List[Pt]:
    """A closed outline around a spine with a per-point radius.

    This is how tails, ears and tapering limbs are drawn: describe the centre
    line and how thick it is at each step, and get back a smooth closed shape
    with a rounded tip.
    """
    n = len(spine)
    left: List[Pt] = []
    right: List[Pt] = []
    for i, (x, y) in enumerate(spine):
        if i == 0:
            dx, dy = spine[1][0] - x, spine[1][1] - y
        elif i == n - 1:
            dx, dy = x - spine[-2][0], y - spine[-2][1]
        else:
            dx = spine[i + 1][0] - spine[i - 1][0]
            dy = spine[i + 1][1] - spine[i - 1][1]
        L = math.hypot(dx, dy) or 1.0
        nx, ny = -dy / L, dx / L
        r = radii[i]
        left.append((x + nx * r, y + ny * r))
        right.append((x - nx * r, y - ny * r))

    # rounded cap at the tip
    tx, ty = spine[-1]
    dx, dy = tx - spine[-2][0], ty - spine[-2][1]
    L = math.hypot(dx, dy) or 1.0
    ux, uy = dx / L, dy / L
    px, py = -uy, ux
    r = radii[-1]
    tip = []
    for i in range(1, cap):
        a = math.pi * i / cap
        tip.append((tx + px * r * math.cos(a) + ux * r * math.sin(a),
                    ty + py * r * math.cos(a) + uy * r * math.sin(a)))

    # rounded cap at the base
    bx, by = spine[0]
    dx, dy = spine[1][0] - bx, spine[1][1] - by
    L = math.hypot(dx, dy) or 1.0
    ux, uy = dx / L, dy / L
    px, py = -uy, ux
    r = radii[0]
    base = []
    for i in range(1, cap):
        a = math.pi * i / cap
        base.append((bx - px * r * math.cos(a) - ux * r * math.sin(a),
                     by - py * r * math.cos(a) - uy * r * math.sin(a)))

    return left + tip + list(reversed(right)) + base


def arc_spine(x0: float, y0: float, length: float, a0: float, a1: float,
              n: int = 14) -> List[Pt]:
    """A spine that sweeps from heading a0 to heading a1 (radians, 0 = right).

    Used for tails and ears where an angle sweep is more natural to animate
    than explicit control points.
    """
    pts = [(x0, y0)]
    step = length / n
    for i in range(n):
        t = (i + 1) / n
        a = a0 + (a1 - a0) * t
        px, py = pts[-1]
        pts.append((px + math.cos(a) * step, py + math.sin(a) * step))
    return pts
