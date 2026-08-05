"""
art_items.py -- cheese, gas clouds, hazards, tiles, props and stage backdrops.

Cheese is the whole point of the game, so each of the seven types gets its own
silhouette and glow rather than a recoloured copy: the player should be able to
tell a 10-point crumb from a 2,500-point golden wheel across the screen.

Tiles are drawn at 96px, which is the game's world tile size at its 1920x1080
internal resolution.
"""

from __future__ import annotations

import math
import random
from typing import Dict, List, Tuple

from veclib import (Canvas, arc_spine, blob_pts, capsule_pts, ellipse_pts,
                    shade, tapered_pts, transform)

DEG = math.pi / 180.0
OUT = "#130E1E"
TILE = 96

# --- cheese ----------------------------------------------------------------
# points, cell size, glow colour. The game reads points straight off this.
CHEESE_TYPES: Dict[str, Dict] = {
    "crumb":   {"points": 10,   "size": 40,  "glow": "#FFD21E"},
    "cube":    {"points": 50,   "size": 56,  "glow": "#FFD21E"},
    "wedge":   {"points": 100,  "size": 72,  "glow": "#FFC63A"},
    "wheel":   {"points": 500,  "size": 96,  "glow": "#FFB020"},
    "singing": {"points": 1000, "size": 104, "glow": "#5CE8FF"},
    "golden":  {"points": 2500, "size": 104, "glow": "#FFE066"},
    "gorgonzola": {"points": 1500, "size": 104, "glow": "#FF4A5A"},
    "moon":    {"points": 5000, "size": 160, "glow": "#CFE8FF"},
    "fake":    {"points": 0,    "size": 72,  "glow": "#B4C832"},
}

CHEESE_BODY = "#FFD21E"
CHEESE_TOP = "#FFECA0"
CHEESE_SH = "#D08C00"
CHEESE_HOLE = "#C07E00"


def _holes(c: Canvas, mask, spots: List[Tuple[float, float, float]]) -> None:
    for (x, y, r) in spots:
        c.clip_shade(mask, ellipse_pts(x, y, r, r), CHEESE_HOLE, 1.0)
        c.clip_shade(mask, ellipse_pts(x, y - r * 0.3, r * 0.8, r * 0.5),
                     shade(CHEESE_HOLE, -0.3), 0.7)


def draw_cheese(kind: str, phase: int = 0) -> Canvas:
    """One cheese sprite. `phase` drives the idle shimmer / bob."""
    spec = CHEESE_TYPES[kind]
    n = spec["size"]
    c = Canvas(n, n, ss=4)
    cx, cy = n / 2, n / 2
    puls = 1.0 + 0.05 * math.sin(phase * math.pi / 2)

    if kind == "crumb":
        c.glow(ellipse_pts(cx, cy, 12, 12), spec["glow"], 6, 0.5)
        m = c.part([(cx - 10, cy + 6), (cx - 4, cy - 9), (cx + 9, cy - 5),
                    (cx + 7, cy + 8)], CHEESE_BODY, OUT, 3.0, top=CHEESE_TOP)
        c.inner_shadow(m, CHEESE_SH, 2, 3, 0.6)

    elif kind == "cube":
        c.glow(ellipse_pts(cx, cy, 18, 18), spec["glow"], 8, 0.5)
        top = [(cx - 16, cy - 6), (cx, cy - 16), (cx + 16, cy - 6), (cx, cy + 4)]
        c.part(top, CHEESE_TOP, OUT, 3.2)
        c.part([(cx - 16, cy - 6), (cx, cy + 4), (cx, cy + 20), (cx - 16, cy + 10)],
               CHEESE_BODY, OUT, 3.2)
        c.part([(cx + 16, cy - 6), (cx, cy + 4), (cx, cy + 20), (cx + 16, cy + 10)],
               CHEESE_SH, OUT, 3.2)

    elif kind in ("wedge", "fake"):
        body = CHEESE_BODY if kind == "wedge" else "#C8D24A"
        c.glow(ellipse_pts(cx, cy, 22, 18), spec["glow"], 9, 0.45)
        pts = [(cx - 26, cy + 14), (cx + 24, cy - 16), (cx + 26, cy + 6),
               (cx - 20, cy + 20)]
        m = c.part(pts, body, OUT, 3.6, top=shade(body, 0.35))
        c.inner_shadow(m, shade(body, -0.4), 3, 4, 0.6)
        _holes(c, m, [(cx - 8, cy + 8, 4.5), (cx + 10, cy - 2, 3.4),
                      (cx + 2, cy + 12, 2.8)])
        if kind == "fake":
            # a fake gives itself away with a painted-on seam
            c.stroke([(cx - 22, cy + 16), (cx + 22, cy - 8)], "#8A9430", 2.4, closed=False)

    elif kind == "wheel":
        c.glow(ellipse_pts(cx, cy, 34, 30), spec["glow"], 12, 0.55)
        side = ellipse_pts(cx, cy + 8, 32, 22)
        c.part(side, CHEESE_SH, OUT, 4.0)
        c.part([(cx - 32, cy + 8), (cx - 32, cy - 4), (cx + 32, cy - 4),
                (cx + 32, cy + 8)], CHEESE_BODY, OUT, 4.0)
        m = c.part(ellipse_pts(cx, cy - 4, 32, 22), CHEESE_TOP, OUT, 4.0)
        _holes(c, m, [(cx - 12, cy - 6, 5), (cx + 10, cy - 10, 4),
                      (cx + 4, cy + 2, 3.4)])
        c.rim_light(m, "#FFFFFF", -4, -4, 0.6)

    elif kind == "singing":
        c.glow(ellipse_pts(cx, cy, 34, 34), spec["glow"], 14, 0.6 * puls)
        pts = [(cx - 28, cy + 18), (cx + 24, cy - 18), (cx + 28, cy + 8),
               (cx - 22, cy + 24)]
        m = c.part(pts, CHEESE_BODY, OUT, 4.0, top=CHEESE_TOP)
        c.inner_shadow(m, CHEESE_SH, 3, 4, 0.6)
        _holes(c, m, [(cx - 8, cy + 10, 5), (cx + 10, cy - 2, 3.6)])
        # a little face, because it sings
        c.part(ellipse_pts(cx - 8, cy + 6, 5, 6), "#FFFFFF", OUT, 2.2)
        c.part(ellipse_pts(cx + 6, cy + 1, 5, 6), "#FFFFFF", OUT, 2.2)
        c.fill(ellipse_pts(cx - 7, cy + 7, 2.4, 2.8), "#160F1E")
        c.fill(ellipse_pts(cx + 7, cy + 2, 2.4, 2.8), "#160F1E")
        c.part(ellipse_pts(cx, cy + 14, 6, 7), "#5A1830", OUT, 2.4)
        # musical notes drifting off
        for i, (nx, ny, s) in enumerate(((cx + 26, cy - 26, 1.0),
                                         (cx + 38, cy - 14, 0.7))):
            off = math.sin((phase + i) * math.pi / 2) * 3
            c.part(ellipse_pts(nx, ny + off, 5 * s, 4 * s), "#5CE8FF", OUT, 2.0)
            c.stroke([(nx + 4 * s, ny + off), (nx + 4 * s, ny - 12 * s + off)],
                     "#5CE8FF", 2.4, closed=False)

    elif kind == "golden":
        c.glow(ellipse_pts(cx, cy, 36, 32), spec["glow"], 16, 0.75 * puls)
        side = ellipse_pts(cx, cy + 8, 32, 22)
        c.part(side, "#C08A10", OUT, 4.0)
        c.part([(cx - 32, cy + 8), (cx - 32, cy - 4), (cx + 32, cy - 4),
                (cx + 32, cy + 8)], "#FFC63A", OUT, 4.0)
        m = c.part(ellipse_pts(cx, cy - 4, 32, 22), "#FFE066", OUT, 4.0)
        _holes(c, m, [(cx - 12, cy - 6, 5), (cx + 10, cy - 10, 4)])
        c.rim_light(m, "#FFFFFF", -4, -4, 0.9)
        for i in range(4):
            a = (phase * 22 + i * 90) * DEG
            sx, sy = cx + math.cos(a) * 40, cy + math.sin(a) * 32
            c.part([(sx, sy - 7), (sx + 2.5, sy - 2.5), (sx + 7, sy),
                    (sx + 2.5, sy + 2.5), (sx, sy + 7), (sx - 2.5, sy + 2.5),
                    (sx - 7, sy), (sx - 2.5, sy - 2.5)], "#FFFFFF", None, 0)

    elif kind == "gorgonzola":
        c.glow(ellipse_pts(cx, cy, 40, 36), spec["glow"], 18, 0.8 * puls)
        # a chunky wedge with a visible cut face, not a flat card
        face = [(cx - 34, cy + 20), (cx - 28, cy - 20), (cx + 30, cy - 14),
                (cx + 26, cy + 26)]
        m = c.part(face, "#F0E2CC", OUT, 4.5, top="#FFF8EC")
        c.inner_shadow(m, "#9C8C74", 4, 6, 0.55)

        # bold blue-red marbling -- the giveaway that this is the strong stuff
        rnd2 = random.Random(11)
        veins = [((-26, 6), (-6, -12), (14, 4), (28, -6)),
                 ((-30, -6), (-10, 10), (10, 18), (26, 12)),
                 ((-16, -16), (0, -2), (16, -16), None),
                 ((-20, 18), (2, 22), (22, 16), None)]
        for i, v in enumerate(veins):
            pts = [(cx + p[0], cy + p[1]) for p in v if p]
            col = ["#C4304A", "#7A3A8A", "#E24A5A", "#8A3A6A"][i % 4]
            c.clip_shade(m, tapered_pts(pts, [4.5, 6.0, 4.5, 3.0][:len(pts)]), col, 1.0)
            c.clip_shade(m, tapered_pts(pts, [2.0, 2.6, 2.0, 1.4][:len(pts)]),
                         shade(col, 0.35), 0.8)

        _holes(c, m, [(cx - 12, cy + 10, 4.5), (cx + 14, cy + 2, 3.4)])
        c.rim_light(m, "#FFFFFF", -4, -5, 0.8)

        # heat shimmer so it reads as fuel rather than food
        for i in range(4):
            a = (phase * 30 + i * 90) * DEG
            sx, sy = cx + math.cos(a) * 42, cy + math.sin(a) * 36
            c.part(ellipse_pts(sx, sy, 4.5, 4.5), "#FF7A18", None, 0)

    elif kind == "moon":
        c.glow(ellipse_pts(cx, cy, 62, 62), spec["glow"], 26, 0.7 * puls)
        m = c.part(ellipse_pts(cx, cy, 56, 56), "#F4E9C8", OUT, 5.0, top="#FFFFFF")
        c.inner_shadow(m, "#B8A57A", 8, 10, 0.55)
        rnd = random.Random(7)
        for _ in range(9):
            a, d = rnd.uniform(0, 6.28), rnd.uniform(6, 42)
            r = rnd.uniform(4, 11)
            c.clip_shade(m, ellipse_pts(cx + math.cos(a) * d, cy + math.sin(a) * d, r, r),
                         "#CBBB94", 1.0)
            c.clip_shade(m, ellipse_pts(cx + math.cos(a) * d, cy + math.sin(a) * d - r * 0.3,
                                        r * 0.75, r * 0.5), "#A8956C", 0.7)
        c.rim_light(m, "#FFFFFF", -6, -7, 0.8)

    return c


# --- gas clouds ------------------------------------------------------------
GAS_TYPES: Dict[str, str] = {
    "green":   "#7CE04A",
    "blue":    "#5CB4FF",
    "yellow":  "#FFD21E",
    "purple":  "#B478FF",
    "rainbow": "#FF7ACF",
}
GAS_CELL = 224


def draw_gas(kind: str = "green", step: int = 0, steps: int = 5) -> Canvas:
    """An expanding puff. `step` runs 0..steps-1 over the cloud's lifetime."""
    c = Canvas(GAS_CELL, GAS_CELL, ss=3)
    cx = cy = GAS_CELL / 2
    t = step / max(1, steps - 1)
    R = 30 + t * 74
    alpha = 0.85 * (1.0 - t * 0.55)
    base = GAS_TYPES[kind]

    rnd = random.Random(step * 31 + hash(kind) % 997)
    if kind == "rainbow":
        cols = ["#FF6B6B", "#FFD21E", "#7CE04A", "#5CB4FF", "#B478FF"]
    else:
        cols = [base, shade(base, 0.3), shade(base, -0.2)]

    c.glow(ellipse_pts(cx, cy, R, R * 0.9), base, 22, alpha * 0.7)
    for i in range(9):
        a = i * 40 * DEG + t * 1.2
        d = R * (0.35 + 0.4 * rnd.random())
        r = R * (0.34 + 0.22 * rnd.random())
        col = cols[i % len(cols)]
        px, py = cx + math.cos(a) * d, cy + math.sin(a) * d * 0.85
        m = c.part(ellipse_pts(px, py, r, r * 0.92), col, OUT, 3.0)
        c.inner_shadow(m, shade(col, -0.35), 3, 4, 0.4)
        c.rim_light(m, "#FFFFFF", -3, -3, 0.35)
    # sparkles so it reads as comic, not toxic
    for i in range(5):
        a = (i * 72 + t * 90) * DEG
        sx, sy = cx + math.cos(a) * R * 0.9, cy + math.sin(a) * R * 0.8
        c.part([(sx, sy - 8), (sx + 3, sy - 3), (sx + 8, sy), (sx + 3, sy + 3),
                (sx, sy + 8), (sx - 3, sy + 3), (sx - 8, sy), (sx - 3, sy - 3)],
               "#FFFFFF", None, 0)
    return c


JET_W, JET_H = 520, 190


def draw_jet(step: int = 0, steps: int = 4) -> Canvas:
    """A concentrated stream, drawn pointing right (the game flips it).

    Narrow at the nozzle and flaring out along its length, with turbulence
    blobs so it reads as pressurised gas rather than a laser.
    """
    c = Canvas(JET_W, JET_H, ss=3)
    cy = JET_H / 2
    t = step / max(1, steps - 1)
    rnd = random.Random(step * 977 + 31)

    # outer flare
    c.glow([(10, cy - 12), (JET_W - 10, cy - 78), (JET_W - 10, cy + 78),
            (10, cy + 12)], "#FF4A5A", 26, 0.55)

    # three nested cones, hottest in the middle
    cones = [("#FF4A5A", 1.00, 4.0), ("#FF9C3A", 0.68, 3.4), ("#FFE9A0", 0.34, 2.6)]
    for col, k, w in cones:
        pts = [(14, cy - 11 * k), (JET_W - 16, cy - 72 * k),
               (JET_W - 16, cy + 72 * k), (14, cy + 11 * k)]
        m = c.part(pts, col, OUT if k == 1.0 else None, w if k == 1.0 else 0)
        if k == 1.0:
            c.inner_shadow(m, "#A81E2E", 4, 6, 0.45)

    # turbulence rolling down the stream
    for i in range(9):
        px = 60 + i * 50 + t * 40
        if px > JET_W - 30:
            px -= JET_W - 90
        spread = 14 + (px / JET_W) * 58
        py = cy + rnd.uniform(-spread, spread)
        r = 10 + rnd.uniform(0, 16) * (px / JET_W)
        col = rnd.choice(["#FF9C3A", "#FFE9A0", "#FF6B6B"])
        c.part(ellipse_pts(px, py, r, r * 0.9), col, None, 0)

    # sparkles at the leading edge
    for i in range(5):
        a = (i * 72 + t * 120) * DEG
        sx = JET_W - 40 + math.cos(a) * 22
        sy = cy + math.sin(a) * 62
        c.part([(sx, sy - 9), (sx + 3, sy - 3), (sx + 9, sy), (sx + 3, sy + 3),
                (sx, sy + 9), (sx - 3, sy + 3), (sx - 9, sy), (sx - 3, sy - 3)],
               "#FFFFFF", None, 0)
    return c


# --- hazards and pickups ---------------------------------------------------

def draw_acorn(size: int = 56, rolling: bool = False) -> Canvas:
    c = Canvas(size, size, ss=4)
    cx, cy = size / 2, size / 2
    s = size / 56.0
    m = c.part(ellipse_pts(cx, cy + 5 * s, 15 * s, 18 * s), "#C08B45", OUT, 3.4 * s)
    c.inner_shadow(m, "#7A5426", 3, 4, 0.6)
    c.rim_light(m, "#E8C078", -3, -4, 0.6)
    cap = [(cx - 17 * s, cy - 6 * s), (cx + 17 * s, cy - 6 * s),
           (cx + 14 * s, cy - 18 * s), (cx - 14 * s, cy - 18 * s)]
    mc = c.part(cap, "#6A3E1A", OUT, 3.4 * s)
    c.inner_shadow(mc, "#3E2210", 3, 4, 0.6)
    c.stroke([(cx, cy - 18 * s), (cx, cy - 26 * s)], "#3E2210", 4 * s, closed=False)
    if rolling:
        c.glow(ellipse_pts(cx, cy, 22 * s, 22 * s), "#FF7A18", 10, 0.4)
    return c


def draw_star(size: int = 40, col: str = "#FFD21E") -> Canvas:
    c = Canvas(size, size, ss=4)
    cx = cy = size / 2
    pts = []
    for i in range(10):
        r = size * (0.46 if i % 2 == 0 else 0.2)
        a = i * 36 * DEG - 90 * DEG
        pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
    c.glow(pts, col, 7, 0.6)
    m = c.part(pts, col, OUT, 3.0)
    c.rim_light(m, "#FFFFFF", -2, -3, 0.7)
    return c


def draw_note(size: int = 40, col: str = "#5CE8FF") -> Canvas:
    c = Canvas(size, size, ss=4)
    s = size / 40.0
    c.glow(ellipse_pts(14 * s, 28 * s, 12 * s, 10 * s), col, 7, 0.6)
    m = c.part(ellipse_pts(14 * s, 28 * s, 9 * s, 7 * s), col, OUT, 3.0)
    c.stroke([(22 * s, 28 * s), (22 * s, 6 * s)], col, 3.4 * s, closed=False)
    c.part([(22 * s, 6 * s), (34 * s, 10 * s), (34 * s, 18 * s), (22 * s, 14 * s)],
           col, OUT, 3.0)
    c.rim_light(m, "#FFFFFF", -2, -2, 0.6)
    return c


def draw_puff(size: int = 48, col: str = "#C8C8DC") -> Canvas:
    c = Canvas(size, size, ss=4)
    cx = cy = size / 2
    for (dx, dy, r) in ((-8, 2, 11), (6, -3, 13), (2, 8, 9)):
        c.part(ellipse_pts(cx + dx, cy + dy, r, r), col, OUT, 2.6)
    return c


# --- tiles -----------------------------------------------------------------

def _tile() -> Canvas:
    return Canvas(TILE, TILE, ss=3)


def draw_tile(kind: str, variant: int = 0) -> Canvas:
    c = _tile()
    T = TILE
    rnd = random.Random(hash((kind, variant)) & 0xFFFF)

    if kind == "grass":
        # The turf must sit flush with the top of the tile: collision uses the
        # tile edge, so any lower and characters appear to float above the grass.
        c.part([(0, 0), (T, 0), (T, T), (0, T)], "#5A3A1E", None, 0)
        m = c.part([(0, 0), (T, 0), (T, 20), (0, 20)], "#3E8C2E", None, 0)
        c.rim_light(m, "#6ED84A", 0, -3, 0.9)
        for i in range(9):
            x = i * (T / 9) + rnd.uniform(0, 6)
            c.stroke([(x, 20), (x + rnd.uniform(-3, 3), 4)], "#6ED84A", 4, closed=False)
        for _ in range(9):
            x, y = rnd.uniform(4, T - 4), rnd.uniform(30, T - 4)
            c.fill(ellipse_pts(x, y, rnd.uniform(3, 7), rnd.uniform(2, 5)), "#4A2E16")
        c.stroke([(0, 20), (T, 20)], "#2A1C0E", 3, closed=False)

    elif kind == "dirt":
        c.part([(0, 0), (T, 0), (T, T), (0, T)], "#5A3A1E", None, 0)
        for _ in range(14):
            x, y = rnd.uniform(2, T - 2), rnd.uniform(2, T - 2)
            c.fill(ellipse_pts(x, y, rnd.uniform(3, 8), rnd.uniform(2, 6)),
                   rnd.choice(["#4A2E16", "#6E4A26"]))

    elif kind == "stone":
        c.part([(0, 0), (T, 0), (T, T), (0, T)], "#4E5468", None, 0)
        for (bx, by, bw, bh) in ((2, 2, 44, 28), (50, 2, 44, 28),
                                 (2, 34, 28, 28), (34, 34, 60, 28),
                                 (2, 66, 60, 28), (66, 66, 28, 28)):
            m = c.part([(bx, by), (bx + bw, by), (bx + bw, by + bh), (bx, by + bh)],
                       "#5E6478", OUT, 2.4)
            c.rim_light(m, "#7E86A0", -2, -3, 0.7)
            c.inner_shadow(m, "#3A4054", 2, 3, 0.6)

    elif kind == "platform":
        m = c.part([(0, 0), (T, 0), (T, 30), (0, 30)], "#8A5E2E", OUT, 3.0,
                   top="#B4813E")
        c.rim_light(m, "#D8A860", 0, -3, 0.9)
        c.inner_shadow(m, "#5A3A18", 0, 5, 0.7)
        for i in range(1, 4):
            c.stroke([(i * T / 4, 2), (i * T / 4, 28)], "#5A3A18", 2.4, closed=False)

    elif kind == "girder":
        m = c.part([(0, 2), (T, 2), (T, 34), (0, 34)], "#C4562A", OUT, 3.0,
                   top="#E8763A")
        c.inner_shadow(m, "#8A2E12", 0, 5, 0.7)
        for i in range(4):
            c.fill(ellipse_pts(12 + i * 24, 18, 4, 4), "#FFC63A")

    elif kind == "ladder":
        for x in (20, T - 20):
            m = c.part([(x - 7, 0), (x + 7, 0), (x + 7, T), (x - 7, T)],
                       "#B4813E", OUT, 3.0)
            c.rim_light(m, "#E0B070", -2, 0, 0.8)
        for i in range(3):
            y = 14 + i * 30
            m = c.part([(14, y), (T - 14, y), (T - 14, y + 12), (14, y + 12)],
                       "#D8A860", OUT, 3.0)
            c.inner_shadow(m, "#8A5E2E", 0, 3, 0.7)

    elif kind == "water":
        c.part([(0, 0), (T, 0), (T, T), (0, T)], "#1A5A9E", None, 0)
        for i in range(3):
            y = 10 + i * 30
            pts = [(x, y + math.sin(x / 12 + i) * 5) for x in range(0, T + 8, 8)]
            c.stroke(pts, "#5CB4FF" if i == 0 else "#2A78C8", 5, closed=False)

    elif kind in ("conveyor_l", "conveyor_r"):
        m = c.part([(0, 4), (T, 4), (T, 34), (0, 34)], "#3A4054", OUT, 3.0)
        c.inner_shadow(m, "#22283A", 0, 4, 0.7)
        d = 1 if kind == "conveyor_r" else -1
        for i in range(4):
            x = 12 + i * 24 + variant * 8
            x = x % T
            c.part([(x, 12), (x + 12 * d, 19), (x, 26)], "#FFC63A", OUT, 2.4)
        for x in (10, T - 10):
            c.part(ellipse_pts(x, 19, 11, 11), "#6E7488", OUT, 3.0)

    elif kind == "spikes":
        for i in range(4):
            x = i * 24
            m = c.part([(x + 2, T), (x + 12, T - 34), (x + 22, T)], "#B4BCD0", OUT, 3.0)
            c.rim_light(m, "#FFFFFF", -2, -2, 0.8)

    elif kind == "crate":
        m = c.part([(4, 4), (T - 4, 4), (T - 4, T - 4), (4, T - 4)], "#A9702F",
                   OUT, 3.4, top="#C98B45")
        c.inner_shadow(m, "#6A3E1A", 4, 5, 0.6)
        c.stroke([(4, 4), (T - 4, T - 4)], "#6A3E1A", 4, closed=False)
        c.stroke([(T - 4, 4), (4, T - 4)], "#6A3E1A", 4, closed=False)

    elif kind == "trunk":
        m = c.part([(10, 0), (T - 10, 0), (T - 10, T), (10, T)], "#6A4020",
                   OUT, 3.4, top="#8A5A2E")
        c.inner_shadow(m, "#3E2210", 4, 0, 0.6)
        for i in range(3):
            c.stroke([(24 + i * 20, 4), (20 + i * 20, T - 4)], "#4E2C14", 3, closed=False)

    elif kind == "hole":
        c.part(ellipse_pts(T / 2, T / 2 + 10, 36, 26), "#0A0710", OUT, 3.4)
        c.stroke(ellipse_pts(T / 2, T / 2 + 10, 36, 26), "#3E2210", 5)

    elif kind == "vault":
        m = c.part([(4, 4), (T - 4, 4), (T - 4, T - 4), (4, T - 4)], "#4E5468",
                   OUT, 3.4, top="#6E7488")
        c.inner_shadow(m, "#2A3044", 4, 5, 0.6)
        c.part(ellipse_pts(T / 2, T / 2, 22, 22), "#8A92A8", OUT, 3.4)
        for i in range(6):
            a = i * 60 * DEG
            c.stroke([(T / 2 + math.cos(a) * 12, T / 2 + math.sin(a) * 12),
                      (T / 2 + math.cos(a) * 26, T / 2 + math.sin(a) * 26)],
                     "#4E5468", 5, closed=False)

    elif kind == "brick":
        c.part([(0, 0), (T, 0), (T, T), (0, T)], "#7A3A2A", None, 0)
        for row in range(3):
            y = row * 32
            off = 0 if row % 2 == 0 else 24
            for col in range(-1, 3):
                x = col * 48 + off
                m = c.part([(x + 3, y + 3), (x + 45, y + 3), (x + 45, y + 29),
                            (x + 3, y + 29)], "#9A4A34", OUT, 2.2)
                c.rim_light(m, "#C46A4A", -2, -2, 0.6)
    return c


TILE_KINDS = ["grass", "dirt", "stone", "platform", "girder", "ladder", "water",
              "conveyor_l", "conveyor_r", "spikes", "crate", "trunk", "hole",
              "vault", "brick"]


# --- props -----------------------------------------------------------------

def draw_prop(kind: str, state: int = 0) -> Canvas:
    if kind == "sign":
        c = Canvas(112, 112, ss=3)
        c.stroke([(56, 108), (56, 54)], "#6A3E1A", 9, closed=False)
        col = "#D8A860" if state == 0 else "#C85A5A"
        m = c.part([(10, 14), (102, 14), (102, 58), (10, 58)], col, OUT, 3.6)
        c.inner_shadow(m, shade(col, -0.4), 3, 4, 0.6)
        d = 1 if state == 0 else -1
        ax = 56 + 22 * d
        c.part([(ax, 24), (ax + 18 * d, 36), (ax, 48), (ax, 41),
                (56 - 24 * d, 41), (56 - 24 * d, 31), (ax, 31)], "#2A1C0E", None, 0)
        return c

    if kind == "switch":
        c = Canvas(96, 96, ss=3)
        m = c.part([(20, 56), (76, 56), (76, 88), (20, 88)], "#4E5468", OUT, 3.4)
        c.inner_shadow(m, "#2A3044", 3, 4, 0.6)
        col = "#F03028" if state == 0 else "#46D83C"
        a = -30 if state == 0 else 30
        c.stroke([(48, 60), (48 + math.sin(a * DEG) * 34, 60 - math.cos(a * DEG) * 34)],
                 "#8A92A8", 10, closed=False)
        mk = c.part(ellipse_pts(48 + math.sin(a * DEG) * 34, 60 - math.cos(a * DEG) * 34,
                                13, 13), col, OUT, 3.4)
        c.glow(ellipse_pts(48 + math.sin(a * DEG) * 34, 60 - math.cos(a * DEG) * 34,
                           16, 16), col, 8, 0.5)
        c.rim_light(mk, "#FFFFFF", -3, -3, 0.6)
        return c

    if kind == "cage":
        c = Canvas(TILE, TILE, ss=3)
        for i in range(5):
            x = 8 + i * 20
            c.part([(x - 4, 6), (x + 4, 6), (x + 4, T_ := TILE - 6), (x - 4, T_)],
                   "#8A92A8", OUT, 2.6)
        c.part([(4, 2), (TILE - 4, 2), (TILE - 4, 14), (4, 14)], "#6E7488", OUT, 3.0)
        c.part([(4, TILE - 14), (TILE - 4, TILE - 14), (TILE - 4, TILE - 2),
                (4, TILE - 2)], "#6E7488", OUT, 3.0)
        return c

    if kind == "chute":
        c = Canvas(TILE, TILE, ss=3)
        m = c.part([(6, 6), (TILE - 6, 6), (TILE - 22, TILE - 6), (22, TILE - 6)],
                   "#3A4054", OUT, 3.6)
        c.inner_shadow(m, "#1A2030", 4, 5, 0.7)
        for i in range(3):
            c.stroke([(18 + i * 4, 20 + i * 8), (TILE - 18 - i * 4, 20 + i * 8)],
                     "#F03028", 4, closed=False)
        return c

    if kind == "door":
        c = Canvas(TILE, TILE * 2, ss=3)
        h = TILE * 2
        open_amt = state / 2.0
        m = c.part([(8, 4 + open_amt * h * 0.8), (TILE - 8, 4 + open_amt * h * 0.8),
                    (TILE - 8, h - 4), (8, h - 4)], "#6A4020", OUT, 4.0, top="#8A5A2E")
        c.inner_shadow(m, "#3E2210", 4, 6, 0.6)
        c.part(ellipse_pts(TILE - 24, h * 0.6, 8, 8), "#FFC63A", OUT, 3.0)
        return c

    if kind == "elevator":
        c = Canvas(TILE * 2, 44, ss=3)
        m = c.part([(4, 4), (TILE * 2 - 4, 4), (TILE * 2 - 4, 34), (4, 34)],
                   "#4E5468", OUT, 3.6, top="#6E7488")
        c.inner_shadow(m, "#2A3044", 0, 5, 0.7)
        for i in range(6):
            c.fill(ellipse_pts(20 + i * 30, 19, 5, 5), "#FFC63A")
        return c

    if kind == "chimney":
        c = Canvas(TILE, TILE + 40, ss=3)
        m = c.part([(14, 30), (TILE - 14, 30), (TILE - 14, TILE + 38), (14, TILE + 38)],
                   "#7A3A2A", OUT, 4.0, top="#9A4A34")
        c.inner_shadow(m, "#4A1E14", 4, 5, 0.6)
        c.part([(6, 12), (TILE - 6, 12), (TILE - 6, 34), (6, 34)], "#5E6478", OUT, 3.6)
        return c

    if kind == "tree":
        c = Canvas(260, 320, ss=3)
        mt = c.part([(112, 300), (148, 300), (156, 150), (104, 150)], "#6A4020",
                    OUT, 5.0, top="#8A5A2E")
        c.inner_shadow(mt, "#3E2210", 5, 0, 0.6)
        for (cx, cy, r) in ((130, 110, 78), (70, 140, 56), (192, 140, 56),
                            (100, 66, 48), (166, 70, 50)):
            m = c.part(ellipse_pts(cx, cy, r, r * 0.86), "#2E7A26", OUT, 5.0,
                       top="#4EA83A")
            c.inner_shadow(m, "#1A4E18", 5, 7, 0.5)
        c.part(ellipse_pts(130, 176, 26, 22), "#1A1020", OUT, 4.0)   # hollow
        return c

    if kind == "machine":
        c = Canvas(TILE * 2, TILE * 2, ss=3)
        W = TILE * 2
        m = c.part([(8, 30), (W - 8, 30), (W - 8, W - 8), (8, W - 8)], "#4E5468",
                   OUT, 4.0, top="#6E7488")
        c.inner_shadow(m, "#2A3044", 5, 6, 0.65)
        for i, col in enumerate(("#F03028", "#FFD21E", "#46D83C")):
            c.part(ellipse_pts(40 + i * 40, 62, 13, 13), col, OUT, 3.2)
            c.glow(ellipse_pts(40 + i * 40, 62, 16, 16), col, 8, 0.4)
        for i in range(2):
            cx = 60 + i * 72
            mg = c.part(ellipse_pts(cx, 140, 34, 34), "#8A92A8", OUT, 3.6)
            for k in range(8):
                a = k * 45 * DEG + state * 0.3
                c.stroke([(cx + math.cos(a) * 20, 140 + math.sin(a) * 20),
                          (cx + math.cos(a) * 40, 140 + math.sin(a) * 40)],
                         "#6E7488", 7, closed=False)
            c.part(ellipse_pts(cx, 140, 12, 12), "#3A4054", OUT, 3.0)
        return c

    raise ValueError(f"unknown prop {kind!r}")


PROPS = {
    "sign": 2, "switch": 2, "cage": 1, "chute": 1, "door": 3, "elevator": 1,
    "chimney": 1, "tree": 1, "machine": 4,
}


# --- stage backdrops -------------------------------------------------------
# Soft, low-frequency art: rendered at half resolution and scaled smoothly by
# the game, which keeps the atlas small without any visible loss.

BG_W, BG_H = 960, 540

STAGE_BACKDROPS = [
    {"name": "cheddar",  "sky": ("#1B2A4A", "#3E2A5E"), "accent": "#2E7A26"},
    {"name": "creek",    "sky": ("#0E2438", "#1A5A6E"), "accent": "#20C8A8"},
    {"name": "lookout",  "sky": ("#2A1E4E", "#6E3A6A"), "accent": "#4EA83A"},
    {"name": "stairway", "sky": ("#241A2E", "#4E2A3A"), "accent": "#C4562A"},
    {"name": "forest",   "sky": ("#101E18", "#2A3E22"), "accent": "#1A4E18"},
    {"name": "burrows",  "sky": ("#140E14", "#3A2418"), "accent": "#6A4020"},
    {"name": "factory",  "sky": ("#161A24", "#3A2E3E"), "accent": "#8A92A8"},
    {"name": "vault",    "sky": ("#0C0A18", "#2A1A4E"), "accent": "#7A46C8"},
]


def draw_backdrop(idx: int) -> Canvas:
    spec = STAGE_BACKDROPS[idx]
    c = Canvas(BG_W, BG_H, ss=1)
    c.gradient_fill([(0, 0), (BG_W, 0), (BG_W, BG_H), (0, BG_H)],
                    spec["sky"][0], spec["sky"][1])
    rnd = random.Random(idx * 977 + 13)

    # stars / motes
    for _ in range(70):
        x, y = rnd.uniform(0, BG_W), rnd.uniform(0, BG_H * 0.7)
        r = rnd.uniform(1.0, 2.6)
        c.fill(ellipse_pts(x, y, r, r), "#FFFFFF")

    # far silhouettes -- hills, trees, girders or machinery per stage
    acc = spec["accent"]
    if idx in (0, 2, 4):
        for k in range(7):
            bx = k * 150 + rnd.uniform(-30, 30)
            h = rnd.uniform(90, 210)
            c.fill([(bx - 70, BG_H), (bx, BG_H - h), (bx + 70, BG_H)],
                   shade(acc, -0.55))
    elif idx in (1, 5):
        for k in range(9):
            bx = k * 120
            c.fill(ellipse_pts(bx, BG_H - 20, 110, rnd.uniform(50, 120)),
                   shade(acc, -0.6))
    else:
        for k in range(8):
            bx = k * 130 + 20
            w, h = rnd.uniform(50, 90), rnd.uniform(120, 300)
            c.fill([(bx, BG_H), (bx, BG_H - h), (bx + w, BG_H - h), (bx + w, BG_H)],
                   shade(acc, -0.6))
            for wy in range(int(BG_H - h) + 20, BG_H - 20, 40):
                for wx in range(int(bx) + 12, int(bx + w) - 10, 26):
                    if rnd.random() < 0.45:
                        c.fill([(wx, wy), (wx + 12, wy), (wx + 12, wy + 18),
                                (wx, wy + 18)], shade(acc, -0.15))

    # ground haze
    c.gradient_fill([(0, BG_H - 120), (BG_W, BG_H - 120), (BG_W, BG_H), (0, BG_H)],
                    shade(spec["sky"][1], -0.4), shade(spec["sky"][1], -0.75))
    return c


# ---------------------------------------------------------------------------
# Build
# ---------------------------------------------------------------------------

def build():
    """Render every item, tile, prop and effect. Returns (images, metadata)."""
    out = []
    meta: Dict[str, Dict] = {"cheese": {}, "gas": {}, "tiles": {}, "props": {},
                             "fx": {}}

    for kind, spec in CHEESE_TYPES.items():
        names = []
        for p in range(4):
            name = f"cheese_{kind}_{p}"
            out.append((name, draw_cheese(kind, p).image()))
            names.append(name)
        meta["cheese"][kind] = {"frames": names, "fps": 6, "loop": True,
                                "points": spec["points"], "size": spec["size"]}

    for kind in GAS_TYPES:
        names = []
        for s in range(5):
            name = f"gas_{kind}_{s}"
            out.append((name, draw_gas(kind, s).image()))
            names.append(name)
        meta["gas"][kind] = {"frames": names, "fps": 12, "loop": False}

    jet_names = []
    for j in range(4):
        name = f"gas_jet_{j}"
        out.append((name, draw_jet(j).image()))
        jet_names.append(name)
    meta["gas"]["jet"] = {"frames": jet_names, "fps": 16, "loop": True,
                          "cell": [JET_W, JET_H]}

    for kind in TILE_KINDS:
        n = 4 if kind.startswith("conveyor") else 1
        names = []
        for v in range(n):
            name = f"tile_{kind}_{v}"
            out.append((name, draw_tile(kind, v).image()))
            names.append(name)
        meta["tiles"][kind] = {"frames": names, "size": TILE}

    for kind, states in PROPS.items():
        names = []
        for s in range(states):
            name = f"prop_{kind}_{s}"
            out.append((name, draw_prop(kind, s).image()))
            names.append(name)
        meta["props"][kind] = {"frames": names}

    fx = {
        "acorn": [draw_acorn(56)],
        "acorn_big": [draw_acorn(128, rolling=True)],
        "star": [draw_star(40, c) for c in ("#FFD21E", "#FF7ACF", "#5CE8FF")],
        "note": [draw_note(40, c) for c in ("#5CE8FF", "#FFD21E", "#B478FF")],
        "puff": [draw_puff(48)],
    }
    for kind, imgs in fx.items():
        names = []
        for i, cv in enumerate(imgs):
            name = f"fx_{kind}_{i}"
            out.append((name, cv.image()))
            names.append(name)
        meta["fx"][kind] = {"frames": names}

    return out, meta


def build_backdrops():
    """Backdrops are kept out of the atlas -- they are large and only one is on
    screen at a time."""
    return [(f"bg_{s['name']}", draw_backdrop(i).image())
            for i, s in enumerate(STAGE_BACKDROPS)]
