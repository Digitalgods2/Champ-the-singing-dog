"""
gen_sprites.py -- builds every spritesheet and the runtime manifest.

Run from the repo root:

    python tools/gen_sprites.py

Outputs:
    assets/sprites/champ.png   + champ.json
    assets/sprites/cast.png    + cast.json
    assets/sprites/items.png   + items.json
    assets/backgrounds/*.png
    assets/manifest.json       (animation tables the game reads at boot)

Backdrops are written as standalone files rather than packed: only one is on
screen at a time, and keeping them out of the atlas keeps the sheets small.
"""

from __future__ import annotations

import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import art_cast
import art_champ
import art_items
from veclib import Sheet

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPRITE_DIR = os.path.join(ROOT, "assets", "sprites")
BG_DIR = os.path.join(ROOT, "assets", "backgrounds")


def main() -> None:
    t0 = time.time()
    manifest = {
        # Bumped every build. The loader appends it to asset URLs so a browser
        # can never pair a cached spritesheet with a newer manifest -- the atlas
        # repacks whenever frames are added, so a stale PNG renders garbage.
        "version": int(time.time()),
        "tile": art_items.TILE,
        "champ": {"cell": [art_champ.CELL_W, art_champ.CELL_H],
                  "anchor": [art_champ.ANCHOR_X, art_champ.ANCHOR_Y]},
        "squirrel": {"cell": [art_cast.SQ_W, art_cast.SQ_H],
                     "anchor": [art_cast.SQ_W // 2, art_cast.SQ_GROUND]},
        "boss": {"cell": [art_cast.BOSS_W, art_cast.BOSS_H]},
        "turtle": {"cell": [art_cast.TURTLE_W, art_cast.TURTLE_H]},
        "llama": {"cell": [art_cast.LLAMA_W, art_cast.LLAMA_H]},
        "sheets": {},
        "anims": {},
    }

    print("rendering champ ...")
    champ_frames, champ_meta = art_champ.build()
    print("rendering cast ...")
    cast_frames, cast_meta = art_cast.build()
    print("rendering items ...")
    item_frames, item_meta = art_items.build()

    for name, frames in (("champ", champ_frames), ("cast", cast_frames),
                         ("items", item_frames)):
        sheet = Sheet(name, max_width=4096, padding=2)
        for fname, img in frames:
            sheet.add(fname, img)
        m = sheet.save(SPRITE_DIR)
        manifest["sheets"][name] = {"image": f"sprites/{name}.png",
                                    "w": m["w"], "h": m["h"],
                                    "frames": m["frames"]}
        print(f"  {name}.png  {m['w']}x{m['h']}  ({len(m['frames'])} frames)")

    manifest["anims"]["champ"] = champ_meta
    manifest["anims"]["squirrels"] = cast_meta["squirrels"]
    manifest["anims"]["boss"] = cast_meta["boss"]
    manifest["anims"]["turtle"] = cast_meta["turtle"]
    manifest["anims"]["llama"] = cast_meta["llama"]
    manifest["anims"]["cheese"] = item_meta["cheese"]
    manifest["anims"]["gas"] = item_meta["gas"]
    manifest["tiles"] = item_meta["tiles"]
    manifest["props"] = item_meta["props"]
    manifest["fx"] = item_meta["fx"]

    print("rendering backdrops ...")
    os.makedirs(BG_DIR, exist_ok=True)
    bgs = []
    for name, img in art_items.build_backdrops():
        img.convert("RGB").save(os.path.join(BG_DIR, f"{name}.jpg"), quality=88)
        bgs.append(f"backgrounds/{name}.jpg")
    manifest["backgrounds"] = bgs
    print(f"  {len(bgs)} backdrops")

    os.makedirs(os.path.join(ROOT, "assets"), exist_ok=True)
    with open(os.path.join(ROOT, "assets", "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=1, sort_keys=True)

    total = len(champ_frames) + len(cast_frames) + len(item_frames)
    print(f"done: {total} sprite frames in {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
