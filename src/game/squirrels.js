/* squirrels.js -- enemy behaviour.
 *
 * Seven types share one body and animation rig and differ by their brain. The
 * rule every type follows: any attack is telegraphed before it lands, and every
 * trick a squirrel plays is temporary or reversible, so the player is never
 * stuck and never hit without warning.
 */
window.CH = window.CH || {};

CH.Squirrel = (function () {
  'use strict';

  const U = CH.util;
  let nextId = 1;

  const SPEED = {
    sneaky: 250, tosser: 190, decoy: 210, tunnel: 240,
    glider: 220, foreman: 200, goldtail: 400
  };

  function Squirrel(world, spec) {
    this.id = nextId++;
    this.world = world;
    this.type = spec.t;
    this.w = 74; this.h = 100;
    this.x = spec.col * CH.tiles.SIZE + (CH.tiles.SIZE - this.w) / 2;
    this.y = CH.tiles.tileY(spec.row) + CH.tiles.SIZE - this.h;
    this.vx = 0; this.vy = 0;
    this.grounded = false;
    this.facing = -1;

    const table = CH.assets.anims('squirrels.' + this.type + '.anims');
    this.anim = new U.Anim(table);
    this.anim.play('idle');
    this.score = CH.assets.anims('squirrels.' + this.type).score;

    this.speed = SPEED[this.type] * world.diff.speed;
    this.patrol = spec.patrol || null;
    this.holes = spec.holes || null;
    this.home = { x: this.x, y: this.y };

    // Squirrels sharing a platform tier should move like a group with rhythm,
    // not like duplicate sprites. The first hops immediately; each tier-mate
    // waits another quarter-beat before taking the same obstacle.
    this.spawnRow = spec.row;
    let tierOrder = 0;
    for (let i = 0; i < world.squirrels.length; i++) {
      if (world.squirrels[i].spawnRow === this.spawnRow) tierOrder++;
    }
    this.hopDelay = (tierOrder % 3) * 0.24;
    this.hopQueued = false;
    this.hopTimer = 0;
    this.hopVelocity = 0;

    this.state = 'idle';
    this.timer = 0;
    this.stunTimer = 0;
    this.freezeTimer = 0;
    this.confuseTimer = 0;
    this.dose = 0;
    this.dead = false;
    this.carrying = null;
    this.warning = 0;          // telegraph timer, drawn as a "!" above
    this.cooldown = U.rand ? 0 : Math.random() * 2;
    this.chatter = Math.random() * 4;
    this.stolenCount = 0;
    this.tunnelT = 0;
    this.gliding = false;
  }

  Squirrel.prototype.centerX = function () { return this.x + this.w / 2; };
  Squirrel.prototype.centerY = function () { return this.y + this.h / 2; };
  Squirrel.prototype.rect = function () {
    return { x: this.x, y: this.y, w: this.w, h: this.h };
  };

  Squirrel.prototype.stun = function (t) {
    this.stunTimer = Math.max(this.stunTimer, t);
    this.state = 'stun';
  };
  Squirrel.prototype.freeze = function (t) { this.freezeTimer = Math.max(this.freezeTimer, t); };
  Squirrel.prototype.confuse = function (t) { this.confuseTimer = Math.max(this.confuseTimer, t); };

  Squirrel.prototype.dropCheese = function () {
    if (!this.carrying) return;
    const c = this.carrying;
    c.carriedBy = null;
    c.loose = true;
    c.vx = -this.facing * 180;
    c.vy = -320;
    this.carrying = null;
  };

  /** Called when a gas cloud finishes it off. */
  Squirrel.prototype.defeat = function () {
    this.dropCheese();
    this.dead = true;
  };

  // --------------------------------------------------------------------------

  Squirrel.prototype.update = function (dt) {
    if (this.dead) return;
    const world = this.world;
    const champ = world.champ;

    if (this.freezeTimer > 0) {
      clearQueuedHop(this);
      this.freezeTimer -= dt;
      this.vx = 0;
      this.anim.play('stun');
      this.anim.update(dt);
      CH.physics.step(this, dt, world.grid, {});
      return;
    }
    if (this.stunTimer > 0) {
      clearQueuedHop(this);
      this.stunTimer -= dt;
      this.vx = U.approach(this.vx, 0, 900 * dt);
      this.anim.play('stun');
      this.anim.update(dt);
      CH.physics.step(this, dt, world.grid, {});
      if (this.stunTimer <= 0) { this.state = 'idle'; this.dose = 0; }
      return;
    }
    if (this.confuseTimer > 0) this.confuseTimer -= dt;
    if (this.warning > 0) this.warning -= dt;

    this.chatter -= dt;
    if (this.chatter <= 0) {
      this.chatter = 3 + Math.random() * 5;
      if (U.dist(this.centerX(), this.centerY(), champ.centerX(), champ.centerY()) < 900) {
        CH.audio.play(Math.random() < 0.5 ? 'chatter_a' : 'chatter_b',
                      { volume: 0.3, throttle: 0.5 });
      }
    }

    const brain = BRAINS[this.type] || BRAINS.sneaky;
    brain.call(this, dt, champ, world);

    if (this.confuseTimer > 0) this.vx = -this.vx;   // runs the wrong way

    if (!this.gliding) {
      CH.physics.step(this, dt, world.grid, {});
      CH.physics.clampToWorld(this);
    }
    if (CH.physics.fellOut(this)) {
      this.dropCheese();
      this.x = this.home.x; this.y = this.home.y; this.vy = 0;
    }

    if (Math.abs(this.vx) > 20) this.facing = U.sign(this.vx);
    this.chooseAnim();
    this.anim.update(dt);

    // touching Champ flusters him (never an instant kill unless he is out of pips)
    if (!champ.dead && champ.invuln <= 0 && U.aabb(this.rect(), champ.rect())) {
      champ.hurt(1);
      this.vx = -this.vx;
    }
  };

  Squirrel.prototype.chooseAnim = function () {
    if (this.stunTimer > 0 || this.freezeTimer > 0) { this.anim.play('stun'); return; }
    if (this.state === 'throw') { this.anim.play('throw'); return; }
    if (this.state === 'taunt') { this.anim.play('taunt'); return; }
    if (this.state === 'statue') { this.anim.play('statue'); return; }
    if (this.gliding && this.anim.table.glide) { this.anim.play('glide'); return; }
    if (this.carrying) { this.anim.play('carry'); return; }
    if (!this.grounded) { this.anim.play('jump'); return; }
    if (Math.abs(this.vx) > 40) { this.anim.play('run'); return; }
    this.anim.play(this.state === 'look' ? 'look' : 'idle');
  };

  // --- shared helpers -------------------------------------------------------

  function clearQueuedHop(self) {
    self.hopQueued = false;
    self.hopTimer = 0;
    self.hopVelocity = 0;
  }

  function hopWithPhase(self, velocity, dt) {
    if (!self.hopQueued) {
      self.hopQueued = true;
      self.hopTimer = self.hopDelay;
      self.hopVelocity = velocity;
    }

    self.hopTimer -= dt;
    if (self.hopTimer > 0) {
      self.vx = 0;
      return;
    }

    if (self.grounded) {
      self.vy = self.hopVelocity;
      self.grounded = false;
    }
    clearQueuedHop(self);
  }

  function patrolStep(self, dt) {
    clearQueuedHop(self);
    if (!self.patrol) {
      // wander around home, turning at ledges and walls
      if (self.vx === 0) self.vx = self.facing * self.speed * 0.5;
      if (CH.physics.ledgeAhead(self, self.world.grid, U.sign(self.vx)) ||
          self.hitWall) {
        self.vx = -self.vx;
      }
      return;
    }
    const left = self.patrol[0] * CH.tiles.SIZE;
    const right = self.patrol[1] * CH.tiles.SIZE;
    if (self.x < left) self.facing = 1;
    if (self.x > right) self.facing = -1;
    self.vx = self.facing * self.speed * 0.55;
    if (CH.physics.ledgeAhead(self, self.world.grid, self.facing)) self.facing = -self.facing;
  }

  /** Nearest cheese this squirrel would bother stealing. */
  function targetCheese(self, minPoints) {
    let best = null, bestD = 1e9;
    const list = self.world.cheese;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (c.collected || c.gone || c.carriedBy || c.fake || c.vaulted) continue;
      if (minPoints && c.points < minPoints) continue;
      const d = U.dist(self.centerX(), self.centerY(), c.x, c.y);
      if (d < bestD) { bestD = d; best = c; }
    }
    return best;
  }

  function chase(self, tx, dt) {
    const dir = U.sign(tx - self.centerX());
    self.vx = dir * self.speed;

    if (self.hopQueued) {
      hopWithPhase(self, self.hopVelocity, dt);
      return;
    }

    // hop over walls and up to ledges
    if (!self.grounded) return;
    if (self.hitWall) {
      hopWithPhase(self, -900, dt);
      return;
    }
    if (CH.physics.ledgeAhead(self, self.world.grid, dir) &&
        Math.abs(tx - self.centerX()) > 60) hopWithPhase(self, -860, dt);
  }

  function nearestHole(self) {
    const holes = self.world.holes;
    if (!holes.length) return null;
    let best = holes[0], bestD = 1e9;
    for (let i = 0; i < holes.length; i++) {
      const d = U.dist(self.centerX(), self.centerY(), holes[i].x, holes[i].y);
      if (d < bestD) { bestD = d; best = holes[i]; }
    }
    return best;
  }

  // --- brains ---------------------------------------------------------------

  const BRAINS = {

    /** Runs at loose cheese, grabs it, and hauls it toward an escape hole. */
    sneaky: function (dt, champ, world) {
      if (this.carrying) {
        const hole = nearestHole(this);
        const tx = hole ? hole.x : (this.facing > 0 ? 1e5 : -1e5);
        chase(this, tx, dt);
        world.dangerPing(this);
        if (hole && U.dist(this.centerX(), this.centerY(), hole.x, hole.y) < 60) {
          world.cheeseEscaped(this.carrying, this);
        }
        return;
      }
      const c = targetCheese(this);
      if (c && U.dist(this.centerX(), this.centerY(), c.x, c.y) < 620) {
        this.state = 'chase';
        chase(this, c.x, dt);
        if (U.dist(this.centerX(), this.centerY(), c.x, c.y) < 56) {
          world.squirrelSteals(this, c);
        }
      } else {
        this.state = 'idle';
        patrolStep(this, dt);
      }
    },

    /** Lobs bouncing acorns from a perch. Telegraphs before each throw. */
    tosser: function (dt, champ, world) {
      this.vx = U.approach(this.vx, 0, 800 * dt);
      const d = Math.abs(champ.centerX() - this.centerX());
      this.facing = U.sign(champ.centerX() - this.centerX()) || this.facing;
      this.timer -= dt;
      if (this.state === 'throw') {
        if (this.anim.done) { this.state = 'idle'; this.timer = 1.6 + Math.random(); }
        return;
      }
      if (d < 900 && this.timer <= 0) {
        if (this.warning <= 0) {
          this.warning = 0.5;              // "!" appears before the throw
          this.timer = 0.5;
        } else {
          this.state = 'throw';
          this.anim.play('throw', true);
          world.spawnAcorn(this.centerX() + this.facing * 40, this.y + 30,
                           this.facing * 460, -420);
          this.timer = 1.8;
        }
      }
    },

    /** Drops fake cheese as bait and taunts from a safe distance. */
    decoy: function (dt, champ, world) {
      this.timer -= dt;
      const d = U.dist(this.centerX(), this.centerY(), champ.centerX(), champ.centerY());
      if (d < 420) {
        this.state = 'taunt';
        this.vx = U.sign(this.centerX() - champ.centerX()) * this.speed * 0.8;
        champ.distract();
        if (this.timer <= 0) {
          this.timer = 3.5;
          world.spawnFake(this.centerX() + this.facing * 90, this.y + this.h);
          CH.audio.play('distract_bell', { volume: 0.5 });
        }
      } else {
        this.state = 'idle';
        patrolStep(this, dt);
      }
    },

    /** Ducks into one hole and pops out of another, cheese in hand. */
    tunnel: function (dt, champ, world) {
      const holes = this.holes || [];
      if (this.state === 'underground') {
        this.tunnelT -= dt;
        if (this.tunnelT <= 0) {
          const h = holes.length ? holes[Math.floor(Math.random() * holes.length)] : null;
          if (h) {
            this.x = h[0] * CH.tiles.SIZE;
            this.y = CH.tiles.tileY(h[1]) + CH.tiles.SIZE - this.h;
          }
          this.state = 'idle';
          this.warning = 0.5;
          CH.audio.play('chatter_b', { volume: 0.4 });
        }
        return;
      }
      if (this.carrying) {
        this.timer -= dt;
        if (this.timer <= 0) {
          world.cheeseEscaped(this.carrying, this);
          this.state = 'underground';
          this.tunnelT = 1.6;
          return;
        }
        chase(this, this.centerX() + this.facing * 200, dt);
        world.dangerPing(this);
        return;
      }
      const c = targetCheese(this);
      if (c && U.dist(this.centerX(), this.centerY(), c.x, c.y) < 700) {
        chase(this, c.x, dt);
        if (U.dist(this.centerX(), this.centerY(), c.x, c.y) < 56) {
          world.squirrelSteals(this, c);
          this.timer = 1.4;
        }
      } else {
        patrolStep(this, dt);
        this.timer -= dt;
        if (this.timer <= 0 && holes.length) {
          this.state = 'underground';
          this.tunnelT = 1.2 + Math.random();
          this.timer = 4;
        }
      }
    },

    /** Perches above Champ and parachutes down using its tail. */
    glider: function (dt, champ, world) {
      if (this.gliding) {
        this.vy = Math.min(this.vy + 500 * dt, 240);       // slow descent
        this.vx = U.approach(this.vx, U.sign(champ.centerX() - this.centerX()) * 190,
                             400 * dt);
        CH.physics.moveX(this, this.vx * dt, world.grid);
        CH.physics.moveY(this, this.vy * dt, world.grid, false);
        if (this.grounded) { this.gliding = false; this.timer = 2.5; }
        return;
      }
      this.vx = U.approach(this.vx, 0, 900 * dt);
      this.timer -= dt;
      const dx = Math.abs(champ.centerX() - this.centerX());
      const above = champ.y > this.y + 80;
      if (above && dx < 320 && this.timer <= 0) {
        if (this.warning <= 0) { this.warning = 0.6; }
        else if (this.warning < 0.05) {
          this.gliding = true;
          this.vy = -80;
          CH.audio.play('chatter_a', { volume: 0.5 });
        }
      }
    },

    /** Runs between switches and flips them, rearranging the stage. */
    foreman: function (dt, champ, world) {
      this.timer -= dt;
      const sw = world.nearestSwitch(this.centerX(), this.centerY());
      if (sw && this.timer <= 0) {
        const d = Math.abs(sw.x - this.centerX());
        if (d > 50) {
          chase(this, sw.x, dt);
        } else {
          this.vx = 0;
          world.toggleSwitch(sw, this);
          this.timer = 4 + Math.random() * 2;
        }
      } else {
        patrolStep(this, dt);
      }
    },

    /** Fast, greedy, and worth a fortune -- drops everything when defeated. */
    goldtail: function (dt, champ, world) {
      if (this.carrying) {
        const hole = nearestHole(this);
        chase(this, hole ? hole.x : 1e5, dt);
        world.dangerPing(this);
        if (hole && U.dist(this.centerX(), this.centerY(), hole.x, hole.y) < 60) {
          world.cheeseEscaped(this.carrying, this);
        }
        return;
      }
      const c = targetCheese(this, 100);
      if (c) {
        chase(this, c.x, dt);
        if (U.dist(this.centerX(), this.centerY(), c.x, c.y) < 56) {
          world.squirrelSteals(this, c);
          this.stolenCount++;
        }
      } else {
        patrolStep(this, dt);
      }
    }
  };

  // --------------------------------------------------------------------------

  Squirrel.prototype.draw = function () {
    if (this.dead) return;
    const key = this.anim.key();
    if (!key) return;
    const scale = CH.tiles.SIZE / 96;
    const opts = { flip: this.facing > 0, scale: scale, ax: 0.5, ay: 1 };
    // sprites are authored facing right; the rig's tail sits on the left, so
    // "facing > 0" flips to match Champ's coordinate convention
    if (this.world.champ.superSniffer > 0 && this.carrying) {
      CH.render.spriteGlow(key, this.centerX(), this.y + this.h, opts, '#FFD21E', 0.5);
    } else {
      CH.render.sprite(key, this.centerX(), this.y + this.h, opts);
    }

    if (this.warning > 0) {
      const ctx = CH.render.ctx;
      const a = 0.5 + 0.5 * Math.sin(this.warning * 30);
      ctx.save();
      ctx.globalAlpha = a;
      CH.render.text('!', this.centerX(), this.y - 34,
                     { size: 56, align: 'center', color: '#FFD21E', glow: '#FF7A18' });
      ctx.restore();
    }
    if (this.confuseTimer > 0) {
      CH.render.text('?', this.centerX() + 40, this.y - 20,
                     { size: 40, align: 'center', color: '#B478FF', glow: '#B478FF' });
    }
  };

  Squirrel.SPEED = SPEED;
  return Squirrel;
})();
