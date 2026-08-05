/* props.js -- acorns, switches, elevators, signs, chutes and particles.
 *
 * Everything in here is stage furniture: hazards Champ dodges, machinery
 * squirrels operate, and the little bursts of stars and notes that sell a hit.
 */
window.CH = window.CH || {};

CH.props = (function () {
  'use strict';

  const U = CH.util;

  // --- acorns ---------------------------------------------------------------

  function Acorn(world, x, y, vx, vy, big) {
    this.world = world;
    this.w = big ? 74 : 44; this.h = this.w;
    this.x = x - this.w / 2; this.y = y;
    this.vx = vx; this.vy = vy;
    this.big = !!big;
    this.grounded = false;
    this.bounces = 0;
    this.spin = 0;
    this.dead = false;
    this.life = 8;
  }

  Acorn.prototype.rect = function () {
    return { x: this.x, y: this.y, w: this.w, h: this.h };
  };

  Acorn.prototype.update = function (dt) {
    this.life -= dt;
    if (this.life <= 0) { this.dead = true; return; }
    this.spin += dt * (this.big ? 6 : 10) * U.sign(this.vx || 1);

    const wasGrounded = this.grounded;
    CH.physics.step(this, dt, this.world.grid, { noConveyor: true });
    if (this.grounded && !wasGrounded) {
      this.vy = this.big ? -260 : -520;      // bounce
      this.bounces++;
      CH.audio.play('acorn_bounce', { volume: 0.4, throttle: 0.05 });
      if (this.bounces > (this.big ? 20 : 4)) this.dead = true;
    }
    if (this.hitWall) this.vx = -this.vx * 0.8;
    if (CH.physics.fellOut(this)) this.dead = true;

    const champ = this.world.champ;
    if (!champ.dead && champ.invuln <= 0 && U.aabb(this.rect(), champ.rect())) {
      champ.hurt(1);
      this.dead = true;
    }
  };

  Acorn.prototype.draw = function () {
    const key = CH.assets.fx()[this.big ? 'acorn_big' : 'acorn'].frames[0];
    CH.render.sprite(key, this.x + this.w / 2, this.y + this.h / 2, {
      scale: this.w / (this.big ? 128 : 56), ax: 0.5, ay: 0.5, rot: this.spin
    });
  };

  // --- switches -------------------------------------------------------------

  function Switch(world, spec) {
    this.world = world;
    this.target = spec.target;
    this.x = (spec.col + 0.5) * CH.tiles.SIZE;
    this.y = CH.tiles.tileY(spec.row) + CH.tiles.SIZE;
    this.on = false;
    this.cool = 0;
  }

  Switch.prototype.rect = function () {
    return { x: this.x - 48, y: this.y - 96, w: 96, h: 96 };
  };

  Switch.prototype.update = function (dt) { if (this.cool > 0) this.cool -= dt; };

  Switch.prototype.draw = function () {
    const key = CH.assets.props().switch.frames[this.on ? 1 : 0];
    CH.render.sprite(key, this.x, this.y, { scale: CH.tiles.SIZE / 96, ax: 0.5, ay: 1 });
  };

  // --- elevators / moving platforms ----------------------------------------

  function Elevator(world, spec) {
    this.world = world;
    this.w = CH.tiles.SIZE * 2;
    this.h = 44 * (CH.tiles.SIZE / 96);
    this.x = spec.col * CH.tiles.SIZE - this.w / 2;
    this.span = spec.span || [3, 8];
    this.topY = CH.tiles.tileY(this.span[0]);
    this.botY = CH.tiles.tileY(this.span[1]);
    this.y = this.botY;
    this.dir = -1;
    this.speed = 130;
    this.active = true;
    this.prevY = this.y;
  }

  Elevator.prototype.rect = function () {
    return { x: this.x, y: this.y, w: this.w, h: this.h };
  };

  Elevator.prototype.update = function (dt) {
    this.prevY = this.y;
    if (!this.active) return;
    this.y += this.dir * this.speed * dt;
    if (this.y < this.topY) { this.y = this.topY; this.dir = 1; }
    if (this.y > this.botY) { this.y = this.botY; this.dir = -1; }

    // carry anything standing on it
    const champ = this.world.champ;
    const top = { x: this.x, y: this.y, w: this.w, h: 14 };
    if (champ.vy >= 0 && U.aabb(champ.rect(), { x: top.x, y: top.y - 6, w: top.w, h: 26 })) {
      champ.y = this.y - champ.h;
      champ.vy = 0;
      champ.grounded = true;
    }
  };

  Elevator.prototype.draw = function () {
    const key = CH.assets.props().elevator.frames[0];
    CH.render.sprite(key, this.x + this.w / 2, this.y + this.h,
                     { scale: CH.tiles.SIZE / 96, ax: 0.5, ay: 1 });
  };

  // --- signs ----------------------------------------------------------------

  function Sign(world, spec) {
    this.world = world;
    this.x = (spec.col + 0.5) * CH.tiles.SIZE;
    this.y = CH.tiles.tileY(spec.row) + CH.tiles.SIZE;
    this.dir = spec.dir === undefined ? 1 : spec.dir;
    this.lying = !!spec.lying;
    this.revealed = false;
  }

  Sign.prototype.draw = function () {
    const key = CH.assets.props().sign.frames[this.lying && this.revealed ? 1 : 0];
    const scale = CH.tiles.SIZE / 96;
    CH.render.sprite(key, this.x, this.y,
                     { scale: scale, ax: 0.5, ay: 1, flip: this.dir < 0 });
    if (this.lying && this.revealed) {
      CH.render.text('LIES', this.x, this.y - 130,
                     { size: 30, align: 'center', color: '#F03028', glow: '#F03028' });
    }
  };

  // --- disposal chute -------------------------------------------------------

  function Chute(world, spec) {
    this.world = world;
    this.x = spec.col * CH.tiles.SIZE;
    this.y = CH.tiles.tileY(spec.row);
    this.w = CH.tiles.SIZE;
    this.h = CH.tiles.SIZE;
  }

  Chute.prototype.rect = function () {
    return { x: this.x, y: this.y, w: this.w, h: this.h };
  };

  Chute.prototype.update = function () {
    const list = this.world.cheese;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (c.collected || c.gone || c.carriedBy) continue;
      if (U.aabb(c.rect(), this.rect())) {
        this.world.cheeseDestroyed(c);
      }
    }
  };

  Chute.prototype.draw = function () {
    const key = CH.assets.props().chute.frames[0];
    CH.render.sprite(key, this.x, this.y, { scale: CH.tiles.SIZE / 96, ax: 0, ay: 0 });
  };

  // --- decorative machine ---------------------------------------------------

  function Machine(world, spec) {
    this.world = world;
    this.x = spec.col * CH.tiles.SIZE;
    this.y = CH.tiles.tileY(spec.row);
    this.t = 0;
  }
  Machine.prototype.update = function (dt) { this.t += dt; };
  Machine.prototype.draw = function () {
    const f = CH.assets.props().machine.frames;
    const key = f[Math.floor(this.t * 8) % f.length];
    CH.render.sprite(key, this.x, this.y, { scale: CH.tiles.SIZE / 96, ax: 0, ay: 0 });
  };

  // --- particles ------------------------------------------------------------

  function Particles() { this.list = []; }

  Particles.prototype.burst = function (x, y, kind, count, opts) {
    opts = opts || {};
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (opts.speed || 300) * (0.4 + Math.random() * 0.8);
      this.list.push({
        kind: kind,
        variant: Math.floor(Math.random() * 3),
        x: x, y: y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - (opts.lift || 120),
        life: opts.life || (0.6 + Math.random() * 0.5),
        maxLife: opts.life || 1.0,
        spin: (Math.random() - 0.5) * 8,
        rot: 0,
        scale: opts.scale || (0.6 + Math.random() * 0.6),
        gravity: opts.gravity === undefined ? 900 : opts.gravity
      });
    }
  };

  Particles.prototype.text = function (x, y, str, col) {
    this.list.push({ kind: 'text', x: x, y: y, vx: 0, vy: -110, str: str,
                     col: col || '#FFD21E', life: 1.1, maxLife: 1.1, gravity: 0 });
  };

  Particles.prototype.update = function (dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.life -= dt;
      if (p.life <= 0) { this.list.splice(i, 1); continue; }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += (p.spin || 0) * dt;
    }
  };

  Particles.prototype.draw = function () {
    const fx = CH.assets.fx();
    for (let i = 0; i < this.list.length; i++) {
      const p = this.list[i];
      const a = CH.util.clamp(p.life / p.maxLife, 0, 1);
      if (p.kind === 'text') {
        CH.render.text(p.str, p.x, p.y, {
          size: 40, align: 'center', color: p.col, glow: p.col,
          outlineWidth: 6
        });
        continue;
      }
      const set = fx[p.kind];
      if (!set) continue;
      const key = set.frames[p.variant % set.frames.length];
      CH.render.sprite(key, p.x, p.y, {
        scale: p.scale * (CH.tiles.SIZE / 96), ax: 0.5, ay: 0.5,
        alpha: a, rot: p.rot
      });
    }
  };

  return { Acorn, Switch, Elevator, Sign, Chute, Machine, Particles };
})();
