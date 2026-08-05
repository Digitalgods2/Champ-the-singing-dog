/* physics.js -- axis-separated AABB collision against the tile grid.
 *
 * Shared by Champ, squirrels and anything else that walks on the level. Moving
 * one axis at a time and resolving after each step is what keeps bodies from
 * catching on tile seams or tunnelling at high speed.
 *
 * A body is { x, y, w, h, vx, vy, grounded, onOneway, ... } where x,y is the
 * top-left corner in world space.
 */
window.CH = window.CH || {};

CH.physics = (function () {
  'use strict';

  const T = function () { return CH.tiles; };

  const GRAVITY = 3400;
  const MAX_FALL = 2100;

  /** Sub-step long moves so nothing passes through a tile in one frame. */
  function maxStep() { return CH.tiles.SIZE * 0.4; }

  function moveX(body, dx, grid) {
    const t = T();
    body.hitWall = false;
    let remaining = dx;
    const step = maxStep();
    while (Math.abs(remaining) > 0.0001) {
      const d = CH.util.clamp(remaining, -step, step);
      remaining -= d;
      body.x += d;
      if (!t.rectSolid(grid, body.x, body.y, body.w, body.h)) continue;

      // back out to the tile edge
      if (d > 0) {
        body.x = t.colAt(body.x + body.w - 1) * t.SIZE - body.w - 0.01;
      } else {
        body.x = (t.colAt(body.x) + 1) * t.SIZE + 0.01;
      }
      body.vx = 0;
      body.hitWall = true;
      break;
    }
  }

  function moveY(body, dy, grid, dropThrough) {
    const t = T();
    body.grounded = false;
    body.onOneway = false;
    body.hitCeiling = false;
    let remaining = dy;
    const step = maxStep();

    while (Math.abs(remaining) > 0.0001) {
      const d = CH.util.clamp(remaining, -step, step);
      remaining -= d;
      const prevBottom = body.y + body.h;
      body.y += d;

      // solid tiles
      if (t.rectSolid(grid, body.x, body.y, body.w, body.h)) {
        if (d > 0) {
          body.y = t.rowAt(body.y + body.h - 1) * t.SIZE + CH.render.PLAY_Y - body.h - 0.01;
          body.grounded = true;
        } else {
          body.y = (t.rowAt(body.y) + 1) * t.SIZE + CH.render.PLAY_Y + 0.01;
          body.hitCeiling = true;
        }
        body.vy = 0;
        break;
      }

      // one-way platforms: only when falling and only from above
      if (d > 0 && !dropThrough) {
        const bottom = body.y + body.h;
        const row = t.rowAt(bottom - 1);
        const top = t.tileY(row);
        if (prevBottom <= top + 2 && bottom > top) {
          const c0 = t.colAt(body.x), c1 = t.colAt(body.x + body.w - 1);
          for (let c = c0; c <= c1; c++) {
            if (t.isOneway(grid, c, row)) {
              body.y = top - body.h - 0.01;
              body.vy = 0;
              body.grounded = true;
              body.onOneway = true;
              return;
            }
          }
        }
      }
    }
  }

  /** Standard gravity + move, with conveyor drag applied when grounded. */
  function step(body, dt, grid, opts) {
    opts = opts || {};
    if (!opts.noGravity) {
      body.vy = Math.min(body.vy + GRAVITY * dt, MAX_FALL);
    }
    let vx = body.vx;
    if (body.grounded && !opts.noConveyor) {
      const dir = conveyorUnder(body, grid);
      if (dir) vx += dir * (opts.conveyorSpeed || 260);
    }
    moveX(body, vx * dt, grid);
    moveY(body, body.vy * dt, grid, opts.dropThrough);
  }

  function conveyorUnder(body, grid) {
    const t = T();
    const row = t.rowAt(body.y + body.h + 2);
    const c0 = t.colAt(body.x), c1 = t.colAt(body.x + body.w - 1);
    for (let c = c0; c <= c1; c++) {
      const d = t.conveyorAt(grid, c, row);
      if (d) return d;
    }
    return 0;
  }

  /** Is there solid ground (or a one-way top) directly beneath the body? */
  function groundBelow(body, grid, reach) {
    const t = T();
    const y = body.y + body.h + (reach || 4);
    const c0 = t.colAt(body.x), c1 = t.colAt(body.x + body.w - 1);
    const row = t.rowAt(y);
    for (let c = c0; c <= c1; c++) {
      if (t.isSolid(grid, c, row) || t.isOneway(grid, c, row)) return true;
    }
    return false;
  }

  /** Would the body walk off a ledge if it kept going in `dir`? Used by the
   *  squirrel AI so enemies do not march into pits. */
  function ledgeAhead(body, grid, dir) {
    const t = T();
    const probeX = dir > 0 ? body.x + body.w + 8 : body.x - 8;
    const row = t.rowAt(body.y + body.h + 8);
    const col = t.colAt(probeX);
    return !(t.isSolid(grid, col, row) || t.isOneway(grid, col, row));
  }

  function wallAhead(body, grid, dir) {
    const t = T();
    const probeX = dir > 0 ? body.x + body.w + 4 : body.x - 4;
    const col = t.colAt(probeX);
    const r0 = t.rowAt(body.y + 4), r1 = t.rowAt(body.y + body.h - 4);
    for (let r = r0; r <= r1; r++) if (t.isSolid(grid, r === r ? col : col, r)) return true;
    return false;
  }

  function centerX(b) { return b.x + b.w / 2; }
  function centerY(b) { return b.y + b.h / 2; }

  function overlapsRect(b, r) { return CH.util.aabb(b, r); }

  /** Keep a body inside the playfield horizontally; vertical escape is a fall. */
  function clampToWorld(body) {
    const maxX = CH.tiles.COLS * CH.tiles.SIZE - body.w;
    if (body.x < 0) { body.x = 0; body.vx = 0; }
    if (body.x > maxX) { body.x = maxX; body.vx = 0; }
  }

  function fellOut(body) {
    return body.y > CH.render.PLAY_Y + CH.render.PLAY_H + 120;
  }

  return {
    GRAVITY, MAX_FALL, step, moveX, moveY, groundBelow, ledgeAhead, wallAhead,
    conveyorUnder, centerX, centerY, overlapsRect, clampToWorld, fellOut
  };
})();
