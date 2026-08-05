/* bot.js -- the attract-mode player.
 *
 * The demo has to look like somebody actually playing, which means it needs
 * three things a naive "walk at the nearest cheese" bot does not have:
 *
 *   1. Ladder routing. Cheese on another floor is reached by walking to a
 *      ladder that spans both rows and climbing it, not by jumping at a wall.
 *   2. Stuck detection. If it stops making progress toward a target it gives up
 *      on that target for a while and picks another. This is what breaks the
 *      oscillation loops that made the old demo obviously robotic.
 *   3. Hazard sense. It will not stroll into water or spikes.
 *
 * It exposes the same interface as CH.input so entity code cannot tell the
 * difference between the bot and a human at the controls.
 */
window.CH = window.CH || {};

CH.Bot = (function () {
  'use strict';

  const U = CH.util;

  const GIVE_UP_SECONDS = 9;      // how long a failed target is ignored
  const STUCK_LIMIT = 1.6;        // seconds of no progress before re-routing
  const PURSUE_LIMIT = 12;        // hard cap on chasing one piece of cheese

  function Bot(world) {
    this.world = world;
    this.state = {};
    this.prev = {};
    this.gasT = 0;
    this.jetT = 0;
    this.jumpT = 0;
    this.target = null;
    this.pursueT = 0;
    this.stuckT = 0;
    this.lastX = 0;
    this.lastY = 0;
    this.patrolT = 0;
    this.patrolDir = 1;
    this.giveUp = {};
    this.ladders = findLadders(world.grid);

    const self = this;
    this.input = {
      axis: function () { return (self.state.right ? 1 : 0) - (self.state.left ? 1 : 0); },
      axisY: function () { return (self.state.down ? 1 : 0) - (self.state.up ? 1 : 0); },
      held: function (a) { return !!self.state[a]; },
      pressed: function (a) { return !!self.state[a] && !self.prev[a]; },
      released: function (a) { return !self.state[a] && !!self.prev[a]; }
    };
  }

  /** Every vertical ladder run in the level, as { col, top, bottom } tile rows. */
  function findLadders(grid) {
    const out = [];
    for (let c = 0; c < CH.tiles.COLS; c++) {
      let r = 0;
      while (r < CH.tiles.ROWS) {
        if (CH.tiles.isLadder(grid, c, r)) {
          const top = r;
          while (r + 1 < CH.tiles.ROWS && CH.tiles.isLadder(grid, c, r + 1)) r++;
          out.push({ col: c, top: top, bottom: r });
        }
        r++;
      }
    }
    return out;
  }

  Bot.prototype.pickTarget = function () {
    const w = this.world;
    const champ = w.champ;

    // On the boss stage the moon cheese stays locked until the vault opens, so
    // chasing cheese alone leaves the demo with nothing to do. Go and flip an
    // unset switch instead -- the boss opens the rest itself once gassed.
    if (w.boss && !w.vaultOpen) {
      const sw = w.switches.filter(function (x) { return !x.on; });
      if (sw.length) {
        let bs = null, bd = 1e9;
        for (let i = 0; i < sw.length; i++) {
          const d = Math.abs(sw[i].x - champ.centerX()) +
                    Math.abs(sw[i].y - champ.centerY()) * 2.2;
          if (d < bd) { bd = d; bs = sw[i]; }
        }
        if (bs && !(this.giveUp['sw' + bs.x] > 0)) {
          this.target = { c: { x: bs.x, y: bs.y - 40, type: 'switch' },
                          i: 'sw' + bs.x, isSwitch: true };
          this.pursueT = 0;
          this.stuckT = 0;
          return;
        }
      }
    }

    let best = null, bestScore = 1e9;
    for (let i = 0; i < w.cheese.length; i++) {
      const c = w.cheese[i];
      if (c.collected || c.gone || c.fake) continue;
      if (c.hidden && champ.superSniffer <= 0) continue;
      if (c.vaulted && !w.vaultOpen) continue;
      if (this.giveUp[i] > 0) continue;
      // prefer cheese on this floor -- climbing costs time
      const score = Math.abs(c.x - champ.centerX()) +
                    Math.abs(c.y - champ.centerY()) * 2.2;
      if (score < bestScore) { bestScore = score; best = { c: c, i: i }; }
    }
    this.target = best;
    this.pursueT = 0;
    this.stuckT = 0;
  };

  /** The ladder that best bridges Champ's row and the target's row. */
  Bot.prototype.ladderFor = function (champRow, targetRow) {
    const lo = Math.min(champRow, targetRow);
    const hi = Math.max(champRow, targetRow);
    const champCol = CH.tiles.colAt(this.world.champ.centerX());
    let best = null, bestD = 1e9;
    for (let i = 0; i < this.ladders.length; i++) {
      const L = this.ladders[i];
      if (L.bottom < lo - 1 || L.top > hi + 1) continue;   // does not span the gap
      const d = Math.abs(L.col - champCol);
      if (d < bestD) { bestD = d; best = L; }
    }
    return best;
  };

  /** Would stepping this way put Champ in water or on spikes? */
  Bot.prototype.hazardAhead = function (dir) {
    const w = this.world, champ = w.champ;
    const col = CH.tiles.colAt(champ.centerX() + dir * 70);
    const row = CH.tiles.rowAt(champ.y + champ.h + 8);
    return CH.tiles.isWater(w.grid, col, row) ||
           CH.tiles.isHazard(w.grid, col, row) ||
           CH.tiles.isHazard(w.grid, col, row - 1);
  };

  Bot.prototype.update = function (dt) {
    const w = this.world;
    const champ = w.champ;
    this.prev = Object.assign({}, this.state);
    this.state = {};

    for (const k in this.giveUp) {
      if (this.giveUp[k] > 0) this.giveUp[k] -= dt;
    }

    if (!this.target || this.target.c.collected || this.target.c.gone ||
        this.pursueT > PURSUE_LIMIT ||
        (this.target.isSwitch && this.pursueT > 14)) {
      this.pickTarget();
    }

    if (!this.target) {
      this.patrol(dt);
      this.applyCombat(dt, champ, w, true);
      return;
    }

    this.pursueT += dt;

    // --- stuck detection ----------------------------------------------------
    if (Math.abs(champ.x - this.lastX) < 14 && Math.abs(champ.y - this.lastY) < 14) {
      this.stuckT += dt;
    } else {
      this.stuckT = Math.max(0, this.stuckT - dt * 0.5);
    }
    this.lastX = champ.x;
    this.lastY = champ.y;

    if (this.stuckT > STUCK_LIMIT) {
      this.giveUp[this.target.i] = GIVE_UP_SECONDS;
      this.target = null;
      this.stuckT = 0;
      this.state.jump = true;           // shake loose on the way out
      return;
    }

    const t = this.target.c;
    const champRow = CH.tiles.rowAt(champ.centerY());
    const targetRow = CH.tiles.rowAt(t.y);
    const dyTiles = champRow - targetRow;       // positive = target is above

    // --- vertical routing via ladders ---------------------------------------
    if (Math.abs(dyTiles) >= 1) {
      const L = this.ladderFor(champRow, targetRow);
      if (L) {
        const lx = (L.col + 0.5) * CH.tiles.SIZE;
        const dx = lx - champ.centerX();
        if (Math.abs(dx) > 34) {
          this.state[dx > 0 ? 'right' : 'left'] = true;
          // small hops keep it moving over lips and one-way edges
          this.jumpT -= dt;
          if (champ.grounded && this.jumpT <= 0 &&
              (champ.hitWall || CH.physics.ledgeAhead(champ, w.grid, dx > 0 ? 1 : -1))) {
            this.state.jump = true;
            this.jumpT = 0.55;
          }
        } else {
          this.state[dyTiles > 0 ? 'up' : 'down'] = true;
        }
        this.applyCombat(dt, champ, w, false);
        return;
      }
    }

    // --- horizontal approach -------------------------------------------------
    const dx = t.x - champ.centerX();
    const dir = dx > 0 ? 1 : -1;
    if (Math.abs(dx) > 26) {
      this.state[dir > 0 ? 'right' : 'left'] = true;
      if (this.hazardAhead(dir) && champ.grounded && this.jumpT <= 0) {
        this.state.jump = true;
        this.jumpT = 0.6;
      }
    }

    this.jumpT -= dt;
    if (champ.grounded && this.jumpT <= 0) {
      const needsHop = champ.hitWall ||
                       CH.physics.ledgeAhead(champ, w.grid, dir) ||
                       (t.y < champ.y - 40 && Math.abs(dx) < 200);
      if (needsHop) { this.state.jump = true; this.jumpT = 0.55; }
    }

    this.applyCombat(dt, champ, w, Math.abs(dx) <= 26);
  };

  /** Nothing to chase: wander so the demo never stands still. */
  Bot.prototype.patrol = function (dt) {
    this.patrolT -= dt;
    if (this.patrolT <= 0) {
      this.patrolT = 2 + Math.random() * 2;
      this.patrolDir = -this.patrolDir;
    }
    if (!this.hazardAhead(this.patrolDir)) {
      this.state[this.patrolDir > 0 ? 'right' : 'left'] = true;
    } else {
      this.patrolDir = -this.patrolDir;
    }
  };

  /** Puff at anything close, and show off the jet when there is fuel. */
  Bot.prototype.applyCombat = function (dt, champ, w, maySteer) {
    this.gasT -= dt;
    this.jetT -= dt;

    let near = null, nearD = 1e9, isBoss = false;
    for (let i = 0; i < w.squirrels.length; i++) {
      const s = w.squirrels[i];
      const d = U.dist(s.centerX(), s.centerY(), champ.centerX(), champ.centerY());
      if (d < nearD) { nearD = d; near = s; }
    }
    // The boss counts as a target too: gassing it is the only thing that opens
    // the vault, so the demo has to know to go after it.
    if (w.boss && !w.boss.dead) {
      const b = w.boss;
      const bc = { centerX: function () { return b.x + b.w / 2; },
                   centerY: function () { return b.y + b.h / 2; } };
      const d = U.dist(bc.centerX(), bc.centerY(), champ.centerX(), champ.centerY());
      // prefer the boss while the vault is shut, even over a closer squirrel
      if (!w.vaultOpen ? d < 620 : d < nearD) { nearD = d; near = bc; isBoss = true; }
    }
    if (!near) return;

    // Both weapons fire backward, so it has to turn away before shooting --
    // which is exactly what a competent human player looks like doing.
    const behind = (near.centerX() - champ.centerX()) * champ.facing < 0;

    if (isBoss) {
      // close the distance first, then turn away and fire
      if (nearD > 190) {
        if (maySteer) {
          this.state[near.centerX() > champ.centerX() ? 'right' : 'left'] = true;
        }
      } else if (!behind) {
        this.state[near.centerX() > champ.centerX() ? 'left' : 'right'] = true;
      } else if (this.gasT <= 0) {
        this.state.gas = true;
        this.gasT = 0.9;
      }
    } else if (nearD < 300) {
      if (!behind) {
        if (maySteer) {
          this.state[near.centerX() > champ.centerX() ? 'left' : 'right'] = true;
        }
      } else if (this.gasT <= 0) {
        this.state.gas = true;
        this.gasT = 1.4;
      }
    }
    if (champ.jetCharges > 0 && nearD < 460 && behind && this.jetT <= 0) {
      this.state.jet = true;
      this.jetT = 3.5;
    }
  };

  Bot.findLadders = findLadders;
  return Bot;
})();
