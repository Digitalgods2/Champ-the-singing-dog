"""
art_cast.py -- squirrels, friendly animals and the boss.

All eight squirrel types share one rig and differ by fur colour, tail colour and
an accessory (hard hat, goggles, a gold tail, a crown), which keeps them
recognisable as a family while still reading as distinct enemies at a glance.

Same construction rules as Champ: parts are stroked at double width and then
filled on top, so each limb ends up with a single clean outline instead of a
stack of overlapping ones.
"""

from __future__ import annotations

import math
from typing import Dict, List, Tuple

from veclib import (Canvas, arc_spine, blob_pts, capsule_pts, ellipse_pts,
                    shade, tapered_pts, transform)

DEG = math.pi / 180.0
OUT = "#130E1E"
OUTLINE_W = 4.0

SQ_W, SQ_H = 140, 130
SQ_GROUND = 122

# --- squirrel types --------------------------------------------------------
# fur, belly, tail, accessory, score -- the game reads score from the manifest.
SQUIRREL_TYPES: Dict[str, Dict] = {
    "sneaky":   {"fur": "#A9702F", "belly": "#E0BE8A", "tail": "#C08B45",
                 "acc": None,        "score": 100},
    "tosser":   {"fur": "#C4622A", "belly": "#EFC49A", "tail": "#D97B38",
                 "acc": "band",      "score": 150},
    "decoy":    {"fur": "#7E8A5A", "belly": "#D6DCA8", "tail": "#96A46A",
                 "acc": "mask",      "score": 200},
    "tunnel":   {"fur": "#7A4A22", "belly": "#C79A62", "tail": "#8E5A2C",
                 "acc": "goggles",   "score": 250},
    "glider":   {"fur": "#D2A05A", "belly": "#F2DCB0", "tail": "#E4B972",
                 "acc": "scarf",     "score": 300},
    "foreman":  {"fur": "#E08030", "belly": "#F7CE9A", "tail": "#F0973F",
                 "acc": "hardhat",   "score": 400},
    "goldtail": {"fur": "#9A6B34", "belly": "#E6C48E", "tail": "#FFC63A",
                 "acc": "goldtail",  "score": 500},
}


# ---------------------------------------------------------------------------
# Squirrel rig
# ---------------------------------------------------------------------------

def _limb(c: Canvas, shapes, fill: str, sh: str) -> None:
    """Stroke every segment, then fill -- one silhouette, no internal seams."""
    for pts in shapes:
        c.stroke(pts, OUT, OUTLINE_W * 2)
    for pts in shapes:
        m = c.fill(pts, fill)
        c.inner_shadow(m, sh, 3, 4, 0.4)


def _bushy_tail(c: Canvas, col: str, sweep: float, curl: float,
                spread: float = 1.0, dx: float = 0, dy: float = 0) -> None:
    """The oversized tail: a tapered spine with a scalloped fluffy edge."""
    spine = arc_spine(56 + dx, 92 + dy, 86 * spread, sweep * DEG,
                      (sweep + curl) * DEG, n=14)
    # scalloped radii give the tail a fluffy silhouette instead of a beanbag
    radii = [(16 + 12 * math.sin(math.pi * i / 13)) * (1 + 0.16 * math.sin(i * 2.3))
             * spread for i in range(len(spine))]
    pts = tapered_pts(spine, radii)
    m = c.part(pts, col, OUT, OUTLINE_W)
    c.inner_shadow(m, shade(col, -0.35), 4, 5, 0.55)
    c.rim_light(m, shade(col, 0.45), -4, -4, 0.7)
    # fur tufts along the outer edge
    for i in range(2, len(spine) - 1, 3):
        x, y = spine[i]
        c.clip_shade(m, ellipse_pts(x - 6, y - 6, 9, 9), shade(col, 0.25), 0.5,
                     blur=1.0)


def draw_squirrel(kind: str = "sneaky",
                  legs: Tuple[float, float, float, float] = (0, 8, 0, 8),
                  arms: Tuple[float, float] = (30, 20),
                  tail: Tuple[float, float] = (215, 70),
                  head_dx: float = 0, head_dy: float = 0, head_rot: float = 0,
                  body_dy: float = 0,
                  eyes: str = "open",
                  holding: str = None,
                  squash: float = 0.0,
                  tail_spread: float = 1.0,
                  stunned: bool = False) -> Canvas:
    """One squirrel frame, facing right."""
    t = SQUIRREL_TYPES[kind]
    fur, belly, tailcol, acc = t["fur"], t["belly"], t["tail"], t["acc"]
    fur_sh = shade(fur, -0.35)
    c = Canvas(SQ_W, SQ_H, ss=4)
    dy = body_dy

    _bushy_tail(c, tailcol, tail[0], tail[1], tail_spread, dy=dy)

    # far limbs
    _limb(c, (capsule_pts(70, 96 + dy, 70 + math.sin(legs[0] * DEG) * 20,
                          96 + dy + math.cos(legs[0] * DEG) * 20, 11, 9),),
          shade(fur, -0.2), fur_sh)

    # body: a pear leaning forward
    body = transform(blob_pts([(48, 78, 1), (58, 54, 1), (82, 48, 1),
                               (98, 66, 1), (96, 96, 1), (78, 112, 1),
                               (56, 104, 1)]),
                     dy=dy, sx=1 + squash * 0.12, sy=1 - squash * 0.16,
                     ox=74, oy=80)
    mb = c.part(body, fur, OUT, OUTLINE_W, top=shade(fur, 0.3))
    c.inner_shadow(mb, fur_sh, 4, 6, 0.5)
    c.clip_shade(mb, transform(ellipse_pts(84, 90, 16, 20), dy=dy), belly, 1.0)
    c.stroke(body, OUT, OUTLINE_W)

    # near legs
    for i, a in enumerate((legs[2], legs[3])):
        hx = 64 + i * 14
        kx = hx + math.sin(a * DEG) * 18
        ky = 100 + dy + math.cos(a * DEG) * 18
        _limb(c, (capsule_pts(hx, 98 + dy, kx, ky, 12, 10),
                  ellipse_pts(kx + 3, ky + 4, 11, 8)), fur, fur_sh)

    # arms
    for i, a in enumerate(arms):
        sx = 88 + i * 4
        ex = sx + math.sin(a * DEG) * 22
        ey = 76 + dy + math.cos(a * DEG) * 22
        _limb(c, (capsule_pts(sx, 74 + dy, ex, ey, 9, 7),
                  ellipse_pts(ex, ey + 2, 8, 7)), fur, fur_sh)

    hx, hy = head_dx, head_dy + dy

    def T(pts):
        return transform(pts, dx=hx, dy=hy, rot=head_rot * DEG, ox=98, oy=44)

    # ear tufts
    for ex, tilt in ((84, -26), (100, -8)):
        spine = arc_spine(ex, 30, 26, (270 + tilt) * DEG, (280 + tilt) * DEG, n=6)
        m = c.part(T(tapered_pts(spine, [10 - i * 1.2 for i in range(len(spine))])),
                   fur, OUT, OUTLINE_W)
        c.inner_shadow(m, fur_sh, 2, 3, 0.5)

    # head
    head = T(blob_pts([(76, 46, 1), (82, 26, 1), (100, 20, 1), (116, 30, 1),
                       (118, 50, 1), (104, 62, 1), (84, 60, 1)]))
    mh = c.part(head, fur, OUT, OUTLINE_W, top=shade(fur, 0.3))
    c.inner_shadow(mh, fur_sh, 3, 5, 0.45)

    # muzzle + buck teeth
    mm = c.part(T(ellipse_pts(116, 48, 14, 11)), belly, OUT, 3.4)
    c.inner_shadow(mm, shade(belly, -0.3), 2, 3, 0.5)
    c.part(T([(118, 54), (126, 54), (126, 64), (122, 66), (118, 64)]),
           "#FFFFFF", OUT, 3.0)
    c.part(T(ellipse_pts(127, 44, 6, 5)), "#2A1F16", OUT, 3.0)

    # eyes -- big and expressive
    if stunned or eyes == "swirl":
        for k in range(2):
            c.stroke(T(ellipse_pts(104, 38, 4 + k * 4, 4 + k * 4)), OUT, 2.6)
    elif eyes == "closed":
        c.stroke(T([(96, 38), (112, 38)]), OUT, 4.0, closed=False)
    else:
        w, h = (13, 14) if eyes in ("wide", "shifty") else (11, 12)
        c.part(T(ellipse_pts(104, 38, w, h)), "#FFFFFF", OUT, 3.0)
        px = 104 + (4 if eyes != "shifty" else -3)
        c.fill(T(ellipse_pts(px, 39, 6, 7)), "#160F1E")
        c.fill(T(ellipse_pts(px - 2, 36, 2.2, 2.2)), "#FFFFFF")
        if eyes == "angry":
            c.stroke(T([(94, 26), (114, 32)]), OUT, 5.0, closed=False)

    # --- accessories that make each type readable at a glance ---------------
    if acc == "hardhat":
        m = c.part(T(blob_pts([(78, 24, 1), (98, 8, 1), (120, 22, 1),
                               (122, 30, 1), (76, 32, 1)])), "#FFD21E", OUT, OUTLINE_W)
        c.inner_shadow(m, "#C08A00", 3, 4, 0.6)
    elif acc == "goggles":
        c.part(T(ellipse_pts(104, 34, 15, 12)), "#5CE8FF", OUT, 3.6)
        c.stroke(T([(90, 32), (76, 30)]), "#3A2A1A", 6.0, closed=False)
    elif acc == "mask":
        c.part(T([(84, 30), (122, 34), (120, 46), (84, 42)]), "#2A2438", OUT, 3.0)
    elif acc == "band":
        c.part(T([(80, 26), (120, 22), (121, 30), (81, 34)]), "#F03028", OUT, 3.0)
    elif acc == "scarf":
        m = c.part(T([(84, 58), (114, 56), (116, 68), (86, 70)]), "#5CE8FF", OUT, 3.4)
        c.inner_shadow(m, "#1C9CC8", 2, 3, 0.6)
    elif acc == "goldtail":
        c.glow(ellipse_pts(50, 50, 40, 40), "#FFC63A", 14, 0.35)

    # --- what it is carrying -------------------------------------------------
    if holding == "cheese":
        hxp, hyp = 112 + hx, 92 + dy
        m = c.part([(hxp, hyp), (hxp + 26, hyp - 6), (hxp + 24, hyp + 16),
                    (hxp, hyp + 18)], "#FFD21E", OUT, OUTLINE_W, top="#FFE9A0")
        c.inner_shadow(m, "#D79A00", 3, 4, 0.6)
    elif holding == "fake":
        hxp, hyp = 112 + hx, 92 + dy
        m = c.part([(hxp, hyp), (hxp + 26, hyp - 6), (hxp + 24, hyp + 16),
                    (hxp, hyp + 18)], "#C8D24A", OUT, OUTLINE_W)
        c.stroke([(hxp + 4, hyp + 2), (hxp + 20, hyp + 14)], "#8A9430", 3.0, closed=False)
    elif holding == "acorn":
        hxp, hyp = 116 + hx, 88 + dy
        m = c.part(ellipse_pts(hxp, hyp, 11, 13), "#C08B45", OUT, 3.4)
        c.inner_shadow(m, "#7A5426", 2, 3, 0.6)
        c.part([(hxp - 11, hyp - 6), (hxp + 11, hyp - 6), (hxp + 9, hyp - 14),
                (hxp - 9, hyp - 14)], "#6A3E1A", OUT, 3.0)

    return c


# ---------------------------------------------------------------------------
# Squirrel animations
# ---------------------------------------------------------------------------

SQ_ANIMS: Dict[str, Dict] = {
    "idle": {"fps": 4, "loop": True, "frames": [
        dict(legs=(0, 8, 0, 8), arms=(30, 20), tail=(215, 70), eyes="open"),
        dict(legs=(0, 8, 0, 8), arms=(24, 26), tail=(222, 64), eyes="open",
             body_dy=-3, head_dy=-2),
    ]},
    "look": {"fps": 5, "loop": True, "frames": [
        dict(tail=(210, 74), eyes="shifty", head_dx=-4),
        dict(tail=(224, 62), eyes="shifty", head_dx=4, body_dy=-2),
    ]},
    "run": {"fps": 14, "loop": True, "frames": [
        dict(legs=(-34, 10, 30, 40), arms=(-30, 40), tail=(228, 58),
             body_dy=-4, squash=-0.08, eyes="wide"),
        dict(legs=(-10, 24, 6, 22), arms=(-10, 20), tail=(218, 66),
             body_dy=0, squash=0.06, eyes="wide"),
        dict(legs=(30, 40, -34, 10), arms=(40, -30), tail=(230, 56),
             body_dy=-4, squash=-0.08, eyes="wide"),
        dict(legs=(6, 22, -10, 24), arms=(20, -10), tail=(216, 68),
             body_dy=0, squash=0.06, eyes="wide"),
    ]},
    "jump": {"fps": 8, "loop": False, "frames": [
        dict(legs=(-40, -14, -36, -10), arms=(-50, -46), tail=(240, 46),
             body_dy=-8, squash=-0.2, eyes="wide"),
        dict(legs=(30, 46, 26, 42), arms=(40, 36), tail=(200, 80),
             body_dy=4, squash=0.22, eyes="closed"),
    ]},
    "throw": {"fps": 10, "loop": False, "frames": [
        dict(arms=(-56, 10), tail=(214, 70), eyes="angry", holding="acorn",
             head_dx=-3),
        dict(arms=(-80, 0), tail=(226, 60), eyes="angry", holding="acorn",
             body_dy=-3),
        dict(arms=(60, 30), tail=(206, 78), eyes="angry", head_dx=4),
    ]},
    "carry": {"fps": 9, "loop": True, "frames": [
        dict(legs=(-24, 8, 22, 32), arms=(70, 62), tail=(220, 64),
             holding="cheese", eyes="open", body_dy=-2),
        dict(legs=(22, 32, -24, 8), arms=(74, 58), tail=(212, 72),
             holding="cheese", eyes="open"),
    ]},
    "taunt": {"fps": 6, "loop": True, "frames": [
        dict(arms=(-64, 20), tail=(232, 54), eyes="closed", holding="fake",
             head_rot=-8, body_dy=-3),
        dict(arms=(-56, 26), tail=(214, 70), eyes="open", holding="fake",
             head_rot=6),
    ]},
    "stun": {"fps": 8, "loop": True, "frames": [
        dict(legs=(-26, 12, 24, 30), arms=(-40, 44), tail=(190, 90),
             stunned=True, squash=0.16, body_dy=4, head_rot=-10),
        dict(legs=(24, 30, -26, 12), arms=(44, -40), tail=(184, 96),
             stunned=True, squash=0.12, body_dy=2, head_rot=10),
    ]},
    "glide": {"fps": 6, "loop": True, "frames": [
        dict(legs=(-40, -30, 40, 30), arms=(-80, 80), tail=(200, 80),
             tail_spread=1.35, eyes="wide", body_dy=-4),
        dict(legs=(-44, -34, 44, 34), arms=(-86, 86), tail=(196, 84),
             tail_spread=1.45, eyes="wide"),
    ]},
    "statue": {"fps": 2, "loop": True, "frames": [
        dict(legs=(0, 4, 0, 4), arms=(6, 6), tail=(238, 44), eyes="closed"),
    ]},
}


# ---------------------------------------------------------------------------
# The Great Nutbrain -- final boss
# ---------------------------------------------------------------------------

BOSS_W, BOSS_H = 300, 280


def draw_nutbrain(pose: str = "idle", frame: int = 0) -> Canvas:
    """The boss squirrel: huge, robed, crowned, and permanently smug."""
    c = Canvas(BOSS_W, BOSS_H, ss=3)
    fur, robe = "#6E4A7A", "#3A2456"
    bob = [0, -6, -3][frame % 3]
    if pose == "confused":
        bob = [4, 8][frame % 2]

    # enormous tail behind everything
    spine = arc_spine(112, 200 + bob, 190, 210 * DEG, 300 * DEG, n=16)
    radii = [30 + 26 * math.sin(math.pi * i / 15) for i in range(len(spine))]
    m = c.part(tapered_pts(spine, radii), "#8A5E96", OUT, 6.0)
    c.inner_shadow(m, "#4E3058", 6, 8, 0.55)
    c.rim_light(m, "#C49AD0", -6, -6, 0.6)

    # robe / body
    body = transform(blob_pts([(96, 150, 1), (120, 96, 1), (170, 88, 1),
                               (204, 118, 1), (210, 190, 1), (188, 240, 1),
                               (120, 244, 1), (92, 200, 1)]), dy=bob)
    mb = c.part(body, robe, OUT, 6.0, top="#5A3A7E")
    c.inner_shadow(mb, "#221340", 6, 9, 0.6)
    c.clip_shade(mb, transform(ellipse_pts(152, 210, 46, 40), dy=bob), "#4E3272", 1.0)

    # arms
    for sgn, a in ((-1, 40 if pose != "confused" else 90), (1, -30)):
        sx = 152 + sgn * 52
        ex = sx + sgn * 40
        ey = 150 + bob + math.cos(a * DEG) * 40
        _limb(c, (capsule_pts(sx, 140 + bob, ex, ey, 18, 14),
                  ellipse_pts(ex, ey + 4, 16, 14)), fur, shade(fur, -0.35))

    # head
    head = transform(blob_pts([(108, 92, 1), (118, 46, 1), (152, 30, 1),
                               (192, 46, 1), (200, 92, 1), (176, 122, 1),
                               (130, 120, 1)]), dy=bob)
    mh = c.part(head, fur, OUT, 6.0, top=shade(fur, 0.3))
    c.inner_shadow(mh, shade(fur, -0.35), 5, 7, 0.5)

    # ears
    for ex in (124, 184):
        spine = arc_spine(ex, 52 + bob, 44, 268 * DEG, 276 * DEG, n=6)
        mm = c.part(tapered_pts(spine, [18 - i * 2.2 for i in range(len(spine))]),
                    fur, OUT, 5.0)
        c.inner_shadow(mm, shade(fur, -0.35), 3, 4, 0.5)

    # crown
    crown = [(112, 46), (124, 16), (138, 40), (152, 8), (166, 40), (180, 16),
             (192, 46)]
    mc = c.part(transform(crown, dy=bob), "#FFC63A", OUT, 5.0)
    c.inner_shadow(mc, "#B8860B", 3, 5, 0.6)
    for jx in (128, 152, 176):
        c.part(transform(ellipse_pts(jx, 40, 6, 6), dy=bob), "#F03028", OUT, 2.6)

    # muzzle + teeth
    c.part(transform(ellipse_pts(178, 96, 26, 20), dy=bob), "#D8B48A", OUT, 5.0)
    c.part(transform([(180, 106), (200, 106), (198, 126), (184, 128)], dy=bob),
           "#FFFFFF", OUT, 4.0)
    c.part(transform(ellipse_pts(198, 90, 10, 8), dy=bob), "#2A1F16", OUT, 4.0)

    # eyes
    if pose == "confused":
        for ex in (146, 176):
            for k in range(2):
                c.stroke(transform(ellipse_pts(ex, 78, 6 + k * 6, 6 + k * 6), dy=bob),
                         OUT, 4.0)
    else:
        for ex in (146, 176):
            c.part(transform(ellipse_pts(ex, 78, 17, 18), dy=bob), "#FFFFFF", OUT, 4.0)
            c.fill(transform(ellipse_pts(ex + 5, 80, 9, 10), dy=bob), "#160F1E")
            c.fill(transform(ellipse_pts(ex + 2, 75, 3.4, 3.4), dy=bob), "#FFFFFF")
        c.stroke(transform([(132, 54), (162, 62)], dy=bob), OUT, 7.0, closed=False)
        c.stroke(transform([(192, 54), (168, 62)], dy=bob), OUT, 7.0, closed=False)
    return c


BOSS_ANIMS: Dict[str, Dict] = {
    "idle":     {"fps": 4, "loop": True,  "frames": [0, 1, 2]},
    "confused": {"fps": 8, "loop": True,  "frames": [0, 1]},
}


# ---------------------------------------------------------------------------
# Friendly animals
# ---------------------------------------------------------------------------

TURTLE_W, TURTLE_H = 150, 100


def draw_turtle(legs_phase: int = 0, head_out: float = 1.0,
                pointing: bool = False, signal: bool = False) -> Canvas:
    """Slow, helpful, and prone to forgetting where it was going."""
    c = Canvas(TURTLE_W, TURTLE_H, ss=4)
    off = 6 if legs_phase % 2 == 0 else -6

    for i, sgn in enumerate((-1, 1, -1, 1)):
        lx = 36 + i * 24
        _limb(c, (capsule_pts(lx, 62, lx + sgn * 6, 84 + sgn * off * 0.4, 11, 9),),
              "#5CA85E", "#2E6B38")

    # head and neck
    if head_out > 0.05:
        hx = 108 + 18 * head_out
        _limb(c, (capsule_pts(104, 54, hx, 40, 13, 12),), "#5CA85E", "#2E6B38")
        mh = c.part(ellipse_pts(hx + 4, 36, 17, 15), "#68B86A", OUT, OUTLINE_W)
        c.inner_shadow(mh, "#2E6B38", 3, 4, 0.5)
        c.part(ellipse_pts(hx + 10, 32, 5, 6), "#FFFFFF", OUT, 2.6)
        c.fill(ellipse_pts(hx + 11, 33, 2.6, 3), "#160F1E")
        c.stroke([(hx + 2, 44), (hx + 14, 44)], OUT, 3.0, closed=False)

    # shell
    shell = blob_pts([(24, 58, 1), (40, 24, 1), (76, 14, 1), (112, 26, 1),
                      (126, 58, 1), (76, 70, 1)])
    ms = c.part(shell, "#B4702A", OUT, 5.0, top="#D89A44")
    c.inner_shadow(ms, "#6E3E12", 5, 7, 0.55)
    # shell plates
    for (px, py, r) in ((56, 36, 15), (76, 30, 16), (96, 36, 15),
                        (66, 52, 13), (88, 52, 13)):
        c.clip_shade(ms, ellipse_pts(px, py, r, r * 0.8), "#8E5418", 0.55)
        c.stroke(ellipse_pts(px, py, r, r * 0.8), "#6E3E12", 2.4)
    c.rim_light(ms, "#E8C078", -4, -5, 0.7)
    c.stroke(shell, OUT, 5.0)

    if pointing:
        c.stroke([(130, 46), (146, 40)], "#FFD21E", 6.0, closed=False)
        c.part([(146, 32), (146, 48), (158, 40)], "#FFD21E", OUT, 3.0)
    if signal:
        c.glow(ellipse_pts(75, 40, 60, 40), "#5CE8FF", 12, 0.5)
    return c


LLAMA_W, LLAMA_H = 160, 210


def draw_llama(pose: str = "idle", frame: int = 0) -> Canvas:
    """Tall, calm, sees things from up high, and will spit at a switch."""
    c = Canvas(LLAMA_W, LLAMA_H, ss=3)
    bob = [0, -4][frame % 2]
    neck_down = pose == "bridge"

    for i, sgn in enumerate((-1, 1, -1, 1)):
        lx = 52 + (i // 2) * 44
        ox = (i % 2) * 10 - 5
        _limb(c, (capsule_pts(lx + ox, 130 + bob, lx + ox + sgn * 4, 194, 13, 10),),
              "#E8DCC0", "#A89878")

    body = transform(blob_pts([(40, 122, 1), (54, 92, 1), (98, 86, 1),
                               (122, 106, 1), (118, 140, 1), (60, 146, 1)]), dy=bob)
    mb = c.part(body, "#F2E8D0", OUT, 5.0, top="#FFFFFF")
    c.inner_shadow(mb, "#B8A888", 5, 7, 0.5)
    # woolly texture
    for (px, py) in ((60, 104), (80, 96), (100, 104), (70, 124), (96, 128)):
        c.clip_shade(mb, ellipse_pts(px, py + bob, 14, 11), "#DCCEB0", 0.45, blur=1.2)

    # neck
    if neck_down:
        spine = [(104, 104 + bob), (124, 96), (142, 96), (156, 100)]
    else:
        spine = [(104, 104 + bob), (110, 76 + bob), (112, 48 + bob), (116, 30 + bob)]
    mn = c.part(tapered_pts(spine, [17, 15, 14, 13]), "#F2E8D0", OUT, 5.0)
    c.inner_shadow(mn, "#B8A888", 4, 5, 0.5)

    hx, hy = spine[-1]
    head = blob_pts([(hx - 16, hy + 6, 1), (hx - 12, hy - 12, 1),
                     (hx + 8, hy - 16, 1), (hx + 22, hy - 6, 1),
                     (hx + 18, hy + 10, 1), (hx - 6, hy + 14, 1)])
    mh = c.part(head, "#F2E8D0", OUT, 5.0)
    c.inner_shadow(mh, "#B8A888", 3, 4, 0.5)

    for ex in (hx - 8, hx + 4):
        spine_e = arc_spine(ex, hy - 14, 22, 272 * DEG, 280 * DEG, n=5)
        c.part(tapered_pts(spine_e, [7 - i for i in range(len(spine_e))]),
               "#F2E8D0", OUT, 3.6)

    c.part(ellipse_pts(hx + 6, hy - 4, 7, 8), "#FFFFFF", OUT, 3.0)
    c.fill(ellipse_pts(hx + 8, hy - 3, 3.6, 4), "#160F1E")
    c.part(ellipse_pts(hx + 18, hy + 2, 9, 7), "#E0D0B4", OUT, 3.0)

    if pose == "spit":
        for i, (sx, sy, r) in enumerate(((hx + 30, hy + 2, 6),
                                         (hx + 44, hy - 2, 4),
                                         (hx + 56, hy - 8, 3))):
            c.part(ellipse_pts(sx, sy, r, r), "#5CE8FF", OUT, 2.4)
    if pose == "point":
        c.glow(ellipse_pts(hx + 10, hy, 40, 30), "#FFD21E", 12, 0.5)
    return c


LLAMA_ANIMS = {
    "idle":   {"fps": 3, "loop": True,  "poses": [("idle", 0), ("idle", 1)]},
    "point":  {"fps": 4, "loop": True,  "poses": [("point", 0), ("point", 1)]},
    "bridge": {"fps": 2, "loop": False, "poses": [("bridge", 0)]},
    "spit":   {"fps": 8, "loop": False, "poses": [("spit", 0), ("spit", 1)]},
}

TURTLE_ANIMS = {
    "walk":   {"fps": 4, "loop": True,  "kwargs": [dict(legs_phase=0), dict(legs_phase=1)]},
    "point":  {"fps": 4, "loop": True,  "kwargs": [dict(legs_phase=0, pointing=True),
                                                   dict(legs_phase=0, pointing=True, signal=True)]},
    "tuck":   {"fps": 4, "loop": False, "kwargs": [dict(head_out=0.5), dict(head_out=0.0)]},
}


# ---------------------------------------------------------------------------
# Build
# ---------------------------------------------------------------------------

def build():
    """Render the whole cast. Returns (named images, metadata)."""
    out = []
    meta: Dict[str, Dict] = {"squirrels": {}, "turtle": {}, "llama": {}, "boss": {}}

    for kind, spec in SQUIRREL_TYPES.items():
        anims: Dict[str, Dict] = {}
        for anim, a in SQ_ANIMS.items():
            # the glider's parachute pose only matters for the glider
            if anim == "glide" and kind != "glider":
                continue
            names = []
            for i, kwargs in enumerate(a["frames"]):
                name = f"sq_{kind}_{anim}_{i}"
                out.append((name, draw_squirrel(kind=kind, **kwargs).image()))
                names.append(name)
            anims[anim] = {"frames": names, "fps": a["fps"], "loop": a["loop"]}
        meta["squirrels"][kind] = {"anims": anims, "score": spec["score"]}

    for anim, a in BOSS_ANIMS.items():
        names = []
        for i in a["frames"]:
            name = f"boss_{anim}_{i}"
            out.append((name, draw_nutbrain(anim, i).image()))
            names.append(name)
        meta["boss"][anim] = {"frames": names, "fps": a["fps"], "loop": a["loop"]}

    for anim, a in TURTLE_ANIMS.items():
        names = []
        for i, kwargs in enumerate(a["kwargs"]):
            name = f"turtle_{anim}_{i}"
            out.append((name, draw_turtle(**kwargs).image()))
            names.append(name)
        meta["turtle"][anim] = {"frames": names, "fps": a["fps"], "loop": a["loop"]}

    for anim, a in LLAMA_ANIMS.items():
        names = []
        for i, (pose, fr) in enumerate(a["poses"]):
            name = f"llama_{anim}_{i}"
            out.append((name, draw_llama(pose, fr).image()))
            names.append(name)
        meta["llama"][anim] = {"frames": names, "fps": a["fps"], "loop": a["loop"]}

    return out, meta
