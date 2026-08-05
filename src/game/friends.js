/* friends.js -- turtles and llamas.
 *
 * Helpful animals. Both always show a clear visual signal before they do
 * anything for Champ, so their help never comes as a surprise, and gas clouds
 * never affect them.
 */
window.CH = window.CH || {};

CH.Friend = (function () {
  'use strict';

  const U = CH.util;

  function Friend(world, spec) {
    this.world = world;
    this.kind = spec.kind;                 // 'turtle' | 'llama'
    this.role = spec.role || 'point';      // point | ferry | reveal | bridge | spit
    this.span = spec.span || null;         // tile range for ferry/bridge

    const dims = CH.assets.meta()[this.kind].cell;
    this.w = dims[0] * (CH.tiles.SIZE / 96) * 0.7;
    this.h = dims[1] * (CH.tiles.SIZE / 96) * 0.7;

    this.x = spec.col * CH.tiles.SIZE;
    this.y = CH.tiles.tileY(spec.row) + CH.tiles.SIZE - this.h;
    this.vx = 0; this.vy = 0;
    this.grounded = false;
    this.facing = 1;

    this.anim = new U.Anim(CH.assets.anims(this.kind));
    this.anim.play(this.kind === 'turtle' ? 'walk' : 'idle');

    this.signal = 0;              // glow timer -- the "I am about to help" tell
    this.helped = false;
    this.timer = Math.random() * 3;
    this.forgetful = Math.random() < 0.4;   // some turtles turn around for laughs
    this.carrying = null;
    this.dir = 1;
  }

  Friend.prototype.centerX = function () { return this.x + this.w / 2; };
  Friend.prototype.rect = function () {
    return { x: this.x, y: this.y, w: this.w, h: this.h };
  };

  /** Rect Champ can stand on when this animal acts as a platform. */
  Friend.prototype.platformRect = function () {
    if (this.kind === 'turtle') {
      return { x: this.x + 8, y: this.y + 6, w: this.w - 16, h: 18 };
    }
    if (this.role === 'bridge' && this.anim.name === 'bridge') {
      return { x: this.x + this.w * 0.5, y: this.y + 10, w: this.w * 0.8, h: 18 };
    }
    return null;
  };

  Friend.prototype.update = function (dt) {
    const world = this.world;
    const champ = world.champ;
    this.timer -= dt;
    if (this.signal > 0) this.signal -= dt;

    const near = U.dist(this.centerX(), this.y, champ.centerX(), champ.centerY());

    if (this.kind === 'turtle') this.updateTurtle(dt, champ, world, near);
    else this.updateLlama(dt, champ, world, near);

    this.anim.update(dt);
  };

  Friend.prototype.updateTurtle = function (dt, champ, world, near) {
    // Turtles amble slowly and know where the cheese is.
    if (this.role === 'ferry' && this.span) {
      const left = this.span[0] * CH.tiles.SIZE;
      const right = this.span[1] * CH.tiles.SIZE;
      if (this.x < left) this.dir = 1;
      if (this.x > right) this.dir = -1;
      if (this.forgetful && this.timer <= 0) {
        this.dir = -this.dir;                 // forgot where it was going
        this.timer = 4 + Math.random() * 4;
      }
      this.x += this.dir * 70 * dt;
      this.facing = this.dir;
      this.anim.play('walk');
      // carries Champ across water when he stands on the shell
      const p = this.platformRect();
      if (p && champ.vy >= 0 && CH.util.aabb(champ.rect(), p)) {
        champ.y = p.y - champ.h;
        champ.vy = 0;
        champ.grounded = true;
        champ.x += this.dir * 70 * dt;
        if (!this.helped) {
          this.helped = true;
          world.award(250, this.centerX(), this.y, 'TURTLE TAXI!');
        }
      }
      return;
    }

    if (this.role === 'reveal') {
      // Signals, then reveals hidden cheese nearby.
      if (near < 320 && this.timer <= 0) {
        this.signal = 1.2;
        this.timer = 6;
        this.anim.play('point');
        world.revealNearby(this.centerX(), this.y, 600);
        world.message('TURTLE KNOWS A SHORTCUT.');
        world.award(150, this.centerX(), this.y, '');
        return;
      }
      this.anim.play(this.signal > 0 ? 'point' : 'walk');
      return;
    }

    // 'point' -- indicates the nearest cheese
    if (near < 380) {
      this.signal = Math.max(this.signal, 0.5);
      this.anim.play('point');
      this.facing = U.sign(world.nearestCheeseX(this.centerX()) - this.centerX()) || 1;
    } else {
      this.anim.play('walk');
      this.x += this.dir * 40 * dt;
      if (this.timer <= 0) { this.dir = -this.dir; this.timer = 5; }
    }
  };

  Friend.prototype.updateLlama = function (dt, champ, world, near) {
    if (this.role === 'spit') {
      if (near < 420 && this.timer <= 0) {
        this.signal = 1.0;
        this.timer = 5;
        this.anim.play('spit', true);
        const sw = world.nearestSwitch(this.centerX(), this.y);
        if (sw) {
          world.toggleSwitch(sw, this);
          world.message('LLAMA SPITS THE SWITCH!');
          world.award(200, this.centerX(), this.y, '');
        }
        return;
      }
      this.anim.play(this.anim.name === 'spit' && !this.anim.done ? 'spit' : 'idle');
      return;
    }

    if (this.role === 'bridge') {
      if (near < 300) {
        this.signal = Math.max(this.signal, 0.4);
        this.anim.play('bridge');
        const p = this.platformRect();
        if (p && champ.vy >= 0 && CH.util.aabb(champ.rect(), p)) {
          champ.y = p.y - champ.h;
          champ.vy = 0;
          champ.grounded = true;
          if (!this.helped) {
            this.helped = true;
            world.award(250, this.centerX(), this.y, 'LLAMA BRIDGE!');
          }
        }
      } else {
        this.anim.play('idle');
      }
      return;
    }

    // 'point' -- calls out distant cheese and scares weak squirrels off
    if (near < 400 && this.timer <= 0) {
      this.signal = 1.2;
      this.timer = 6;
      this.anim.play('point');
      world.markDistantCheese();
      world.scareSquirrels(this.centerX(), 520);
      world.message('LLAMA HAS VISUAL CONFIRMATION.');
      world.award(150, this.centerX(), this.y, '');
      return;
    }
    this.anim.play(this.signal > 0 ? 'point' : 'idle');
  };

  Friend.prototype.draw = function () {
    const key = this.anim.key();
    if (!key) return;
    const scale = (CH.tiles.SIZE / 96) * 0.7;
    const opts = { flip: this.facing < 0, scale: scale, ax: 0.5, ay: 1 };

    if (this.signal > 0) {
      // the clear "about to help" tell
      const ctx = CH.render.ctx;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.35 + 0.35 * Math.abs(Math.sin(this.signal * 8));
      CH.render.sprite(key, this.centerX(), this.y + this.h, opts);
      ctx.restore();
    }
    CH.render.sprite(key, this.centerX(), this.y + this.h, opts);
  };

  return Friend;
})();
