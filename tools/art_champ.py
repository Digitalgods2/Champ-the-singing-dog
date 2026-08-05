"""
art_champ.py -- Champ's high-resolution sprite rig.

Champ is a pudgy, short-haired white dog covered in large irregular black
patches, with oversized ears, a broad expressive face, a big twitching nose,
short sturdy legs and a round body that bounces when he runs.

He is built as a parametric vector rig rather than painted frame by frame: every
animation is a list of parameter dictionaries (limb angles, ear sweep, head
offset, expression), so ~130 frames stay consistent with one another and a
tweak to his proportions is a one-line change.

Draw order matters -- far limbs, tail, body, near limbs, collar, head, muzzle,
ear, face. Each part is filled, cel-shaded with a clipped shadow, rim-lit, then
stroked with a thick dark outline, which is what keeps the shapes reading
against the dark arcade backgrounds.

Cell is 200x160, anchored bottom-centre, feet resting on y=152.
"""

from __future__ import annotations

import math
from typing import Dict, List, Tuple

from veclib import (Canvas, arc_spine, blob_pts, capsule_pts, ellipse_pts,
                    tapered_pts, transform)

CELL_W, CELL_H = 200, 160
GROUND = 152
ANCHOR_X, ANCHOR_Y = 100, 152  # feet plant here     # where the game positions him

# --- palette ---------------------------------------------------------------
COAT = "#F5F5FB"
COAT_SH = "#B2B5CD"
PATCH = "#3C3754"
PATCH_HI = "#544D71"
PATCH_SH = "#26213A"
OUT = "#130E1E"
NOSE = "#1E1729"
NOSE_HI = "#6E6784"
TONGUE = "#FF5F8F"
TONGUE_SH = "#C43567"
COLLAR = "#E8322C"
COLLAR_SH = "#A11C1C"
GOLD = "#FFC63A"
EYE_WHITE = "#FFFFFF"
EYE_DARK = "#191426"

OUTLINE_W = 4.0
DEG = math.pi / 180.0


# ---------------------------------------------------------------------------
# Body parts
# ---------------------------------------------------------------------------

def _leg(c: Canvas, hip: Tuple[float, float], a1: float, a2: float,
         l1: float = 24, l2: float = 20, r: float = 15,
         dark: bool = False) -> None:
    """A two-segment leg with a paw. Angles are degrees from straight down."""
    hx, hy = hip
    kx = hx + math.sin(a1 * DEG) * l1
    ky = hy + math.cos(a1 * DEG) * l1
    px = kx + math.sin(a2 * DEG) * l2
    py = ky + math.cos(a2 * DEG) * l2

    body = COAT if not dark else COAT_SH
    sh = COAT_SH if not dark else "#9598B0"

    shapes = (capsule_pts(hx, hy, kx, ky, r, r * 0.82),
              capsule_pts(kx, ky, px, py, r * 0.82, r * 0.7),
              ellipse_pts(px + math.sin(a2 * DEG) * 3, py + 2, r * 0.95, r * 0.72))
    for pts in shapes:
        c.stroke(pts, OUT, OUTLINE_W * 2)
    for pts in shapes:
        m = c.fill(pts, body)
        c.inner_shadow(m, sh, 3, 4, 0.4)


def _tail(c: Canvas, sweep: float, curl: float, lift: float) -> None:
    """Big expressive tail. `sweep` is the base heading in degrees
    (180 = straight back, 270 = straight up), `curl` how far it hooks over."""
    sweep += 35   # rig calibration: rotates poses into an up-and-back arc
    spine = arc_spine(26, 62 - lift, 34, sweep * DEG, (sweep + curl) * DEG, n=12)
    pts = tapered_pts(spine, [17 - i * 0.95 for i in range(len(spine))])
    m = c.part(pts, COAT, OUT, OUTLINE_W)
    c.inner_shadow(m, COAT_SH, 4, 5, 0.5)
    c.rim_light(m, "#FFFFFF", -3, -3, 0.5)


def _ear(c: Canvas, droop: float, flap: float, dx: float = 0, dy: float = 0,
         behind: bool = False) -> None:
    """Oversized floppy ear. `droop` is the base heading in degrees
    (90 = straight down), `flap` the sweep along its length."""
    spine = arc_spine(130 + dx, 24 + dy, 58, droop * DEG, (droop + flap) * DEG, n=12)
    pts = tapered_pts(spine, [17 - i * 0.75 for i in range(len(spine))])
    m = c.part(pts, PATCH_SH if behind else PATCH, OUT, OUTLINE_W)
    if not behind:
        c.inner_shadow(m, PATCH_SH, 3, 4, 0.6)
        c.rim_light(m, PATCH_HI, -3, -3, 0.7)


def _body(c: Canvas, dy: float, squash: float) -> None:
    sy, sx = 1.0 - squash * 0.18, 1.0 + squash * 0.14
    nodes = [(24, 84, 1), (38, 52, 1), (74, 38, 1), (110, 48, 1),
             (126, 78, 1), (116, 110, 1), (76, 124, 1), (34, 112, 1)]
    pts = transform(blob_pts(nodes), dy=dy, sx=sx, sy=sy, ox=74, oy=82)
    m = c.part(pts, COAT, OUT, OUTLINE_W, top="#FFFFFF")
    c.inner_shadow(m, COAT_SH, 5, 8, 0.55)
    c.rim_light(m, "#FFFFFF", -4, -5, 0.6)

    # fur markings -- large and irregular, clipped to the body silhouette
    p1 = transform(blob_pts([(28, 76, 1), (46, 48, 1), (74, 48, 1), (84, 78, 1),
                             (70, 108, 1), (38, 106, 1)]),
                   dy=dy, sx=sx, sy=sy, ox=74, oy=82)
    c.clip_shade(m, p1, PATCH, 1.0)
    c.clip_shade(m, transform(p1, dx=5, dy=7), PATCH_SH, 0.45)

    p2 = transform(blob_pts([(96, 94, 1), (120, 90, 1), (126, 110, 1), (102, 118, 1)]),
                   dy=dy, sx=sx, sy=sy, ox=74, oy=82)
    c.clip_shade(m, p2, PATCH, 1.0)
    c.stroke(pts, OUT, OUTLINE_W)


def _head(c: Canvas, dx: float, dy: float, rot: float) -> None:
    nodes = [(116, 50, 1), (122, 26, 1), (146, 14, 1), (170, 24, 1),
             (178, 48, 1), (170, 72, 1), (146, 82, 1), (122, 74, 1)]
    pts = transform(blob_pts(nodes), dx=dx, dy=dy, rot=rot * DEG, ox=146, oy=48)
    m = c.part(pts, COAT, OUT, OUTLINE_W, top="#FFFFFF")
    c.inner_shadow(m, COAT_SH, 4, 6, 0.5)
    c.rim_light(m, "#FFFFFF", -4, -4, 0.65)

    # a patch over the ear base, so the head is not a plain white ball
    ph = transform(blob_pts([(118, 36, 1), (138, 16, 1), (158, 24, 1),
                             (142, 54, 1), (120, 56, 1)]),
                   dx=dx, dy=dy, rot=rot * DEG, ox=146, oy=48)
    c.clip_shade(m, ph, PATCH, 1.0)
    c.stroke(pts, OUT, OUTLINE_W)


def _muzzle(c: Canvas, dx: float, dy: float, rot: float, open_amt: float) -> None:
    pts = transform(ellipse_pts(174, 62 + open_amt * 4, 23, 18 + open_amt * 3),
                    dx=dx, dy=dy, rot=rot * DEG, ox=146, oy=48)
    m = c.part(pts, COAT, OUT, OUTLINE_W, top="#FFFFFF")
    c.inner_shadow(m, COAT_SH, 3, 5, 0.4)


def _nose(c: Canvas, dx: float, dy: float, rot: float, glow: float) -> None:
    def T(pts):
        return transform(pts, dx=dx, dy=dy, rot=rot * DEG, ox=146, oy=48)

    if glow > 0:
        col = ["#FF9CBC", "#FF7A18", "#F03028", "#FFD21E"][min(3, int(glow * 4))]
        c.glow(T(ellipse_pts(186, 54, 18, 16)), col, 9, min(1.0, glow))
    m = c.part(T(ellipse_pts(186, 54, 12, 10, rot=-0.25)), NOSE, OUT, OUTLINE_W)
    c.rim_light(m, NOSE_HI, -3, -4, 0.9)
    c.fill(T(ellipse_pts(183, 56, 3.0, 4.4, rot=0.3)), "#0B0812")


def _eye(c: Canvas, state: str, dx: float, dy: float, rot: float) -> None:
    ex, ey = 154, 40

    def T(pts):
        return transform(pts, dx=dx, dy=dy, rot=rot * DEG, ox=146, oy=48)

    if state in ("closed", "happy"):
        arc = [(ex - 12 + i * 24 / 14,
                ey + (6 if state == "happy" else 0) - math.sin(math.pi * i / 14) * 10)
               for i in range(15)]
        c.part(T(tapered_pts(arc, [3.6] * 15)), OUT, None, 0)
        return

    if state == "dizzy":
        for k in range(2):
            c.stroke(T(ellipse_pts(ex, ey, 5 + k * 5, 5 + k * 5)), OUT, 3.0)
        return

    w, h = 12, 13
    if state == "wide":
        w, h = 14, 15
    elif state == "determined":
        h = 10
    elif state == "sparkle":
        w, h = 13, 14

    c.part(T(ellipse_pts(ex, ey, w, h)), EYE_WHITE, OUT, 3.2)

    px, py = ex + 3, ey + 1
    if state == "look_up":
        py = ey - 4
    elif state == "look_back":
        px = ex - 4
    elif state == "determined":
        py = ey - 1
    c.fill(T(ellipse_pts(px, py, 6.5, 7.5)), EYE_DARK)
    c.fill(T(ellipse_pts(px - 2.5, py - 3, 2.4, 2.4)), "#FFFFFF")
    if state == "sparkle":
        c.fill(T(ellipse_pts(px + 3, py + 3, 1.6, 1.6)), "#FFFFFF")


def _brow(c: Canvas, state: str, dx: float, dy: float, rot: float) -> None:
    if state == "none":
        return
    ex, ey = 154, 20
    tilt = {"normal": 0, "raised": -4, "high": -9, "angry": 12, "worried": -12}[state]
    lift = {"normal": 0, "raised": -7, "high": -12, "angry": 2, "worried": -3}[state]
    c.stroke(transform([(ex - 14, ey + lift + tilt), (ex + 14, ey + lift - tilt)],
                       dx=dx, dy=dy, rot=rot * DEG, ox=146, oy=48),
             OUT, 6.0, closed=False)


def _mouth(c: Canvas, state: str, dx: float, dy: float, rot: float) -> None:
    def T(pts):
        return transform(pts, dx=dx, dy=dy, rot=rot * DEG, ox=146, oy=48)

    # The open mouth must stay inside the white muzzle -- a near-black mouth
    # that spills past it just vanishes into the background and leaves the
    # tongue floating in mid-air.
    mx, my = 174, 66

    if state == "closed":
        c.stroke(T([(mx - 15, my - 2), (mx - 4, my + 5), (mx + 7, my - 1)]),
                 OUT, 4.0, closed=False)
    elif state == "smile":
        c.stroke(T([(mx - 16, my - 4), (mx - 5, my + 7), (mx + 8, my - 2)]),
                 OUT, 4.5, closed=False)
    elif state in ("open", "bark", "sing", "grin"):
        h = {"open": 11, "bark": 14, "sing": 13, "grin": 8}[state]
        w = {"open": 14, "bark": 16, "sing": 11, "grin": 15}[state]
        pts = ellipse_pts(mx - 2, my + 6, w, h)
        mm = c.part(T(pts), "#5A1830", OUT, 4.0)
        c.clip_shade(mm, T(ellipse_pts(mx - 2, my + 6 + h * 0.45, w * 0.7, h * 0.6)),
                     TONGUE, 1.0)
    elif state == "pant":
        c.stroke(T([(mx - 15, my - 2), (mx - 3, my + 5), (mx + 7, my)]),
                 OUT, 4.0, closed=False)
        m = c.part(T(ellipse_pts(mx - 5, my + 13, 7, 11)), TONGUE, OUT, 3.6)
        c.inner_shadow(m, TONGUE_SH, 2, 3, 0.6)
        c.stroke(T([(mx - 5, my + 6), (mx - 5, my + 19)]), TONGUE_SH, 2.2, closed=False)
    elif state == "chew":
        c.stroke(T([(mx - 13, my), (mx - 2, my + 7), (mx + 6, my + 1)]),
                 OUT, 4.0, closed=False)


def _collar(c: Canvas, dx: float, dy: float) -> None:
    m = c.part(capsule_pts(120 + dx, 62 + dy, 132 + dx, 90 + dy, 11, 11),
               COLLAR, OUT, OUTLINE_W)
    c.inner_shadow(m, COLLAR_SH, 3, 4, 0.7)
    mt = c.part(ellipse_pts(132 + dx, 98 + dy, 9, 9), GOLD, OUT, 3.4)
    c.inner_shadow(mt, "#B8860B", 2, 3, 0.6)


def _cheese_in_mouth(c: Canvas, dx: float, dy: float) -> None:
    """A wedge of cheese held in his jaws."""
    m = c.part([(158 + dx, 76 + dy), (192 + dx, 68 + dy),
                (190 + dx, 96 + dy), (158 + dx, 98 + dy)],
               "#FFD21E", OUT, OUTLINE_W, top="#FFE9A0")
    c.inner_shadow(m, "#D79A00", 3, 4, 0.6)
    for (hx, hy, r) in ((170, 80, 4), (182, 88, 3.2), (174, 92, 2.6)):
        c.fill(ellipse_pts(hx + dx, hy + dy, r, r), "#D79A00")


# ---------------------------------------------------------------------------
# Frame composition
# ---------------------------------------------------------------------------

def draw_champ(
    legs: Tuple[float, ...] = (0, 0, 0, 0, 0, 0, 0, 0),
    tail: Tuple[float, float, float] = (190, 70, 0),
    ear: Tuple[float, float] = (95, 25),
    eyes: str = "open",
    brows: str = "normal",
    mouth: str = "closed",
    body_dy: float = 0,
    head_dx: float = 0,
    head_dy: float = 0,
    head_rot: float = 0,
    nose_glow: float = 0.0,
    squash: float = 0.0,
    carry: bool = False,
    collar: bool = True,
) -> Canvas:
    """Compose one side-view Champ frame, facing right.

    `legs` is eight degrees-from-vertical values: hip and knee for the far back
    leg, far front leg, near back leg and near front leg, in that order.
    """
    c = Canvas(CELL_W, CELL_H, ss=4)
    dy = body_dy
    hd_x, hd_y = head_dx, head_dy + dy

    # far side first, in shadow
    _tail(c, tail[0], tail[1], tail[2] - dy)
    _ear(c, ear[0] + 8, ear[1], dx=hd_x - 12, dy=hd_y + 4, behind=True)
    _leg(c, (56, 92 + dy), legs[0], legs[1], dark=True)
    _leg(c, (110, 88 + dy), legs[2], legs[3], dark=True)

    _body(c, dy, squash)

    _leg(c, (48, 96 + dy), legs[4], legs[5])
    _leg(c, (102, 92 + dy), legs[6], legs[7])

    if collar:
        _collar(c, hd_x, hd_y)

    _head(c, hd_x, hd_y, head_rot)
    _muzzle(c, hd_x, hd_y, head_rot,
            1.0 if mouth in ("bark", "sing", "open") else 0.0)
    if carry:
        _cheese_in_mouth(c, hd_x, hd_y)
    _ear(c, ear[0], ear[1], dx=hd_x, dy=hd_y)
    _brow(c, brows, hd_x, hd_y, head_rot)
    _eye(c, eyes, hd_x, hd_y, head_rot)
    _mouth(c, mouth, hd_x, hd_y, head_rot)
    _nose(c, hd_x, hd_y, head_rot, nose_glow)
    return c


def draw_champ_front(step: int = 0, eyes: str = "open", mouth: str = "closed",
                     body_dy: float = 0, nose_glow: float = 0.0,
                     arms_up: bool = False) -> Canvas:
    """Front-facing Champ, used for ladder climbing and celebrations."""
    c = Canvas(CELL_W, CELL_H, ss=4)
    dy = body_dy
    off = 8 if step % 2 == 0 else -8

    for sgn, o in ((-1, off), (1, -off)):
        x0 = 100 + sgn * 30
        y1 = (62 if arms_up else 96) + o
        m = c.part(capsule_pts(x0, 92 + dy, x0 + sgn * 16, y1 + dy, 15, 12),
                   COAT_SH, OUT, OUTLINE_W)
        c.inner_shadow(m, "#9598B0", 3, 4, 0.5)

    for sgn, o in ((-1, -off), (1, off)):
        x0 = 100 + sgn * 22
        m = c.part(capsule_pts(x0, 120 + dy, x0 + sgn * 6, 148 + dy + o * 0.3, 16, 13),
                   COAT_SH, OUT, OUTLINE_W)
        c.inner_shadow(m, "#9598B0", 3, 4, 0.5)

    body = transform(blob_pts([(64, 106, 1), (76, 74, 1), (100, 66, 1),
                               (124, 74, 1), (136, 106, 1), (124, 138, 1),
                               (100, 146, 1), (76, 138, 1)]), dy=dy)
    mb = c.part(body, COAT, OUT, OUTLINE_W, top="#FFFFFF")
    c.inner_shadow(mb, COAT_SH, 5, 7, 0.5)
    c.clip_shade(mb, transform(blob_pts([(66, 96, 1), (88, 78, 1), (98, 106, 1),
                                         (80, 132, 1), (64, 122, 1)]), dy=dy),
                 PATCH, 1.0)
    c.stroke(body, OUT, OUTLINE_W)

    for sgn in (-1, 1):
        spine = arc_spine(100 + sgn * 26, 40 + dy, 64,
                          (90 - sgn * 55) * DEG, (90 - sgn * 20) * DEG, n=10)
        m = c.part(tapered_pts(spine, [21 - i * 1.1 for i in range(len(spine))]),
                   PATCH, OUT, OUTLINE_W)
        c.inner_shadow(m, PATCH_SH, 3, 4, 0.5)

    head = transform(ellipse_pts(100, 48, 40, 38), dy=dy)
    mh = c.part(head, COAT, OUT, OUTLINE_W, top="#FFFFFF")
    c.inner_shadow(mh, COAT_SH, 4, 6, 0.45)
    c.clip_shade(mh, transform(ellipse_pts(78, 36, 20, 18), dy=dy), PATCH, 1.0)
    c.stroke(head, OUT, OUTLINE_W)

    for sgn in (-1, 1):
        ex = 100 + sgn * 16
        c.part(transform(ellipse_pts(ex, 44, 11, 12), dy=dy), EYE_WHITE, OUT, 3.0)
        c.fill(transform(ellipse_pts(ex, 46, 6, 7), dy=dy), EYE_DARK)
        c.fill(transform(ellipse_pts(ex - 2, 43, 2.2, 2.2), dy=dy), "#FFFFFF")

    c.part(transform(ellipse_pts(100, 68, 24, 17), dy=dy), COAT, OUT, OUTLINE_W)
    if nose_glow > 0:
        col = ["#FF9CBC", "#FF7A18", "#F03028", "#FFD21E"][min(3, int(nose_glow * 4))]
        c.glow(transform(ellipse_pts(100, 62, 18, 15), dy=dy), col, 8, nose_glow)
    mn = c.part(transform(ellipse_pts(100, 62, 13, 11), dy=dy), NOSE, OUT, 3.6)
    c.rim_light(mn, NOSE_HI, -2, -3, 0.9)
    if mouth in ("open", "bark"):
        c.part(transform(ellipse_pts(100, 80, 13, 11), dy=dy), "#2A1020", OUT, 3.6)
    else:
        c.stroke(transform([(88, 76), (100, 84), (112, 76)], dy=dy),
                 OUT, 4.0, closed=False)
    return c


def draw_champ_up(nose_glow: float = 0.0, mouth: str = "sing") -> Canvas:
    """Head tilted skyward -- the singing pose."""
    return draw_champ(tail=(215, 60, 4), ear=(120, 30), eyes="closed",
                      brows="high", mouth=mouth, head_dx=-10, head_dy=-14,
                      head_rot=-22, nose_glow=nose_glow)


# ---------------------------------------------------------------------------
# Animations
# ---------------------------------------------------------------------------

def _run_cycle() -> List[Dict]:
    key = [
        (-34, -10, 30, 46, 26, 40, -30, -6),
        (-10, 14, 6, 30, 4, 24, -8, 16),
        (18, 34, -26, -6, -22, -2, 20, 32),
        (34, 44, -34, -14, -30, -10, 32, 42),
        (10, 26, -8, 14, -6, 12, 12, 28),
        (-26, -4, 22, 38, 18, 34, -24, -2),
    ]
    bob = [-4, 0, -3, -6, -1, -3]
    tails = [(196, 72, 6), (206, 64, 10), (192, 76, 4),
             (200, 70, 8), (210, 62, 10), (194, 74, 5)]
    ears = [(72, 34), (58, 42), (78, 28), (66, 38), (56, 44), (74, 32)]
    return [dict(legs=k, body_dy=b, tail=t, ear=e, eyes="determined",
                 brows="normal", mouth="pant", squash=0.06 if b > -2 else -0.04)
            for k, b, t, e in zip(key, bob, tails, ears)]


def _walk_cycle() -> List[Dict]:
    key = [
        (-18, -2, 16, 26, 14, 22, -16, 0),
        (0, 10, 0, 14, 0, 12, 0, 8),
        (16, 26, -18, -2, -16, 0, 14, 22),
        (0, 12, 0, 8, 0, 10, 0, 14),
    ]
    tails = [(192, 74, 2), (200, 68, 5), (188, 78, 2), (204, 66, 5)]
    return [dict(legs=k, tail=t, ear=(92, 26), eyes="open", mouth="closed",
                 body_dy=0 if i % 2 == 0 else -3)
            for i, (k, t) in enumerate(zip(key, tails))]


def _idle_cycle() -> List[Dict]:
    return [
        dict(tail=(190, 70, 0), ear=(95, 25), eyes="open", mouth="closed"),
        dict(tail=(204, 62, 3), ear=(88, 30), eyes="open", mouth="closed", body_dy=-2),
        dict(tail=(186, 76, 1), ear=(95, 25), eyes="happy", mouth="smile"),
        dict(tail=(208, 60, 3), ear=(84, 34), eyes="open", mouth="closed", body_dy=-2),
        dict(tail=(192, 72, 0), ear=(70, 20), eyes="look_up", mouth="closed", head_rot=-6),
        dict(tail=(202, 64, 2), ear=(95, 25), eyes="open", mouth="smile", body_dy=-2),
    ]


def _sniff_cycle() -> List[Dict]:
    return [
        dict(head_dy=8, head_rot=8, ear=(102, 22), eyes="closed", mouth="closed",
             tail=(196, 70, 2), nose_glow=0.3),
        dict(head_dy=12, head_rot=12, ear=(106, 18), eyes="closed", mouth="chew",
             tail=(206, 62, 4), nose_glow=0.7),
        dict(head_dy=8, head_rot=9, ear=(102, 22), eyes="open", mouth="closed",
             tail=(192, 74, 2), nose_glow=1.0),
        dict(head_dy=13, head_rot=13, ear=(108, 16), eyes="closed", mouth="chew",
             tail=(204, 64, 4), nose_glow=0.6),
    ]


def _bark_cycle() -> List[Dict]:
    return [
        dict(ear=(70, 40), eyes="determined", brows="angry", mouth="closed",
             head_dx=-6, tail=(212, 58, 4)),
        dict(ear=(56, 48), eyes="wide", brows="angry", mouth="bark", head_dx=8,
             head_dy=-6, head_rot=-8, tail=(216, 56, 6), body_dy=-4),
        dict(ear=(60, 46), eyes="wide", brows="angry", mouth="bark", head_dx=6,
             head_rot=-5, tail=(200, 68, 4)),
        dict(ear=(88, 30), eyes="open", brows="normal", mouth="open",
             tail=(208, 60, 3)),
    ]


def _jump_frames() -> List[Dict]:
    return [
        dict(legs=(-20, 40, 20, 46, 18, 44, -18, 38), tail=(215, 55, 8),
             ear=(50, 50), eyes="wide", brows="raised", mouth="open",
             squash=-0.22, body_dy=-6),
        dict(legs=(-40, -20, 34, 50, 30, 46, -38, -18), tail=(220, 50, 10),
             ear=(44, 54), eyes="determined", mouth="open", squash=-0.12, body_dy=-2),
        dict(legs=(-30, -6, 26, 40, 24, 36, -28, -4), tail=(190, 76, 4),
             ear=(60, 44), eyes="wide", brows="worried", mouth="open"),
        dict(legs=(-24, 34, 24, 38, 22, 36, -22, 32), tail=(170, 90, 0),
             ear=(104, 20), eyes="closed", brows="worried", mouth="closed",
             squash=0.3, body_dy=6),
    ]


def _dig_cycle() -> List[Dict]:
    return [
        dict(legs=(0, 6, -46, -30, 0, 8, -40, -24), head_dy=14, head_rot=14,
             ear=(104, 20), eyes="closed", mouth="chew", tail=(198, 68, 3), body_dy=4),
        dict(legs=(0, 6, -20, 10, 0, 8, -14, 16), head_dy=18, head_rot=16,
             ear=(110, 16), eyes="closed", mouth="open", tail=(208, 60, 5), body_dy=4),
        dict(legs=(0, 6, -46, -30, 0, 8, -40, -24), head_dy=14, head_rot=14,
             ear=(104, 20), eyes="open", mouth="chew", tail=(198, 68, 3), body_dy=2),
    ]


def _slide_frames() -> List[Dict]:
    return [
        dict(legs=(-46, -34, -40, -26, -44, -32, -38, -24), tail=(220, 50, 8),
             ear=(48, 52), eyes="wide", brows="raised", mouth="open",
             squash=0.24, body_dy=8),
        dict(legs=(-50, -38, -30, -14, -48, -36, -28, -12), tail=(212, 56, 6),
             ear=(52, 50), eyes="determined", brows="worried", mouth="pant",
             squash=0.2, body_dy=8),
    ]


def _eat_cycle() -> List[Dict]:
    return [
        dict(head_dy=8, head_rot=6, ear=(100, 22), eyes="happy", mouth="open",
             tail=(200, 66, 3), carry=True),
        dict(head_dy=12, head_rot=8, ear=(104, 20), eyes="closed", mouth="chew",
             tail=(210, 58, 5), carry=True),
        dict(head_dy=6, head_rot=4, ear=(95, 25), eyes="happy", mouth="smile",
             tail=(214, 56, 5)),
        dict(ear=(84, 32), eyes="sparkle", mouth="grin", tail=(218, 54, 6), body_dy=-3),
    ]


def _gas_frames() -> List[Dict]:
    return [
        dict(tail=(250, 30, 8), ear=(76, 34), eyes="wide", brows="raised",
             mouth="closed", body_dy=-3),
        dict(tail=(258, 24, 10), ear=(64, 42), eyes="closed", brows="angry",
             mouth="grin", squash=0.18, legs=(-14, 26, 12, 30, 12, 28, -12, 24)),
        dict(tail=(264, 20, 12), ear=(52, 50), eyes="closed", brows="angry",
             mouth="bark", squash=0.26, body_dy=4),
        dict(tail=(226, 46, 6), ear=(88, 28), eyes="happy", brows="high",
             mouth="grin", body_dy=-4),
    ]


def _dizzy_cycle() -> List[Dict]:
    return [
        dict(eyes="dizzy", brows="worried", mouth="pant", ear=(110, 14),
             tail=(100, 40, -6), head_dx=-8, head_rot=-10,
             legs=(-26, -8, 22, 36, -20, -4, 26, 40)),
        dict(eyes="dizzy", brows="worried", mouth="open", ear=(60, 44),
             tail=(104, 36, -6), head_dx=8, head_rot=10, body_dy=-3,
             legs=(24, 38, -24, -6, 28, 42, -22, -2)),
        dict(eyes="closed", brows="worried", mouth="pant", ear=(112, 12),
             tail=(102, 38, -6), legs=(-16, 4, 14, 28, -12, 8, 18, 32)),
    ]


def _celebrate_cycle() -> List[Dict]:
    return [
        dict(eyes="sparkle", brows="high", mouth="grin", ear=(46, 54),
             tail=(230, 44, 8), body_dy=-10, squash=-0.2,
             legs=(-30, 30, 30, 40, 28, 38, -28, 28)),
        dict(eyes="happy", brows="high", mouth="bark", ear=(88, 28),
             tail=(206, 62, 4), squash=0.14),
        dict(eyes="sparkle", brows="high", mouth="grin", ear=(40, 58),
             tail=(236, 40, 10), body_dy=-16, squash=-0.26,
             legs=(-44, -20, 44, 56, 42, 54, -42, -18)),
        dict(eyes="happy", brows="raised", mouth="open", ear=(92, 26),
             tail=(212, 58, 5), squash=0.1),
    ]


def _distracted_cycle() -> List[Dict]:
    return [
        dict(eyes="look_back", brows="raised", mouth="open", ear=(66, 40),
             tail=(186, 78, 0), head_dx=-10, head_rot=-6),
        dict(eyes="wide", brows="raised", mouth="open", ear=(58, 46),
             tail=(206, 62, 3), head_dx=-14, head_rot=-10, body_dy=-4),
        dict(eyes="look_back", brows="worried", mouth="closed", ear=(98, 22),
             tail=(190, 74, 1), head_dx=-10, head_rot=-4),
    ]


def _hurt_frames() -> List[Dict]:
    return [
        dict(eyes="wide", brows="worried", mouth="bark", ear=(40, 58),
             tail=(98, 42, -6), squash=-0.2, body_dy=-8,
             legs=(-40, -18, 40, 52, 38, 50, -38, -16)),
        dict(eyes="closed", brows="worried", mouth="open", ear=(46, 54),
             tail=(103, 37, -6), squash=0.12,
             legs=(-30, 26, 30, 40, 28, 38, -28, 24)),
    ]


def _carry_cycle() -> List[Dict]:
    return [dict(b, carry=True, mouth="closed", eyes="happy") for b in _walk_cycle()]


ANIMATIONS: Dict[str, Dict] = {
    "idle":       {"frames": _idle_cycle(),       "fps": 5,  "loop": True},
    "walk":       {"frames": _walk_cycle(),       "fps": 8,  "loop": True},
    "run":        {"frames": _run_cycle(),        "fps": 14, "loop": True},
    "sniff":      {"frames": _sniff_cycle(),      "fps": 7,  "loop": True},
    "bark":       {"frames": _bark_cycle(),       "fps": 12, "loop": False},
    "jump":       {"frames": _jump_frames(),      "fps": 10, "loop": False},
    "dig":        {"frames": _dig_cycle(),        "fps": 10, "loop": True},
    "slide":      {"frames": _slide_frames(),     "fps": 8,  "loop": True},
    "eat":        {"frames": _eat_cycle(),        "fps": 7,  "loop": False},
    "gas":        {"frames": _gas_frames(),       "fps": 12, "loop": False},
    "dizzy":      {"frames": _dizzy_cycle(),      "fps": 8,  "loop": True},
    "celebrate":  {"frames": _celebrate_cycle(),  "fps": 9,  "loop": True},
    "distracted": {"frames": _distracted_cycle(), "fps": 7,  "loop": True},
    "hurt":       {"frames": _hurt_frames(),      "fps": 6,  "loop": False},
    "carry":      {"frames": _carry_cycle(),      "fps": 8,  "loop": True},
}

CLIMB_FRAMES = [
    dict(step=0, eyes="determined", mouth="closed"),
    dict(step=1, eyes="open", mouth="open", body_dy=-4),
    dict(step=0, eyes="determined", mouth="closed"),
    dict(step=1, eyes="open", mouth="open", body_dy=4),
]

SING_FRAMES = [
    dict(mouth="sing", nose_glow=0.4),
    dict(mouth="open", nose_glow=0.8),
    dict(mouth="sing", nose_glow=1.0),
    dict(mouth="bark", nose_glow=0.6),
]


def build():
    """Render every Champ frame. Returns (named images, animation metadata)."""
    out = []
    meta: Dict[str, Dict] = {}

    for anim, spec in ANIMATIONS.items():
        names = []
        for i, kwargs in enumerate(spec["frames"]):
            name = f"champ_{anim}_{i}"
            out.append((name, draw_champ(**kwargs).image()))
            names.append(name)
        meta[anim] = {"frames": names, "fps": spec["fps"], "loop": spec["loop"]}

    names = []
    for i, kwargs in enumerate(CLIMB_FRAMES):
        name = f"champ_climb_{i}"
        out.append((name, draw_champ_front(**kwargs).image()))
        names.append(name)
    meta["climb"] = {"frames": names, "fps": 8, "loop": True}

    names = []
    for i, kwargs in enumerate(SING_FRAMES):
        name = f"champ_sing_{i}"
        out.append((name, draw_champ_up(**kwargs).image()))
        names.append(name)
    meta["sing"] = {"frames": names, "fps": 6, "loop": True}

    return out, meta
