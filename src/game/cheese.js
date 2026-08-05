/* cheese.js -- the objective and the reward.
 *
 * Cheese types, the collection chain multiplier, and the special effects that
 * rare cheese grants (gas upgrades, Super Sniffer mode, singing performances).
 */
window.CH = window.CH || {};

CH.Cheese = (function () {
  'use strict';

  const U = CH.util;
  const CHAIN_WINDOW = 2.0;      // seconds to keep a chain alive

  // What each type does beyond its points.
  const EFFECTS = {
    crumb:   {},
    cube:    {},
    wedge:   { refill: 1 },
    wheel:   { refill: 1, gas: 'yellow', charges: 3, sing: true },
    singing: { refill: 1, gas: 'blue', charges: 3, sing: true },
    golden:  { refill: 2, gas: 'rainbow', charges: 2, superSniffer: 14, sing: true },
    gorgonzola: { refill: 1, jet: 3, sing: true },
    moon:    { refill: 3, sing: true, stageEnd: true },
    fake:    { fake: true }
  };

  function Cheese(world, spec) {
    const meta = CH.assets.anims('cheese')[spec.t];
    this.world = world;
    this.type = spec.t;
    this.points = meta.points;
    this.size = meta.size;
    this.anim = new U.Anim({ idle: { frames: meta.frames, fps: meta.fps, loop: true } });
    this.anim.play('idle');

    this.x = (spec.col + 0.5) * CH.tiles.SIZE;
    this.y = CH.tiles.tileY(spec.row) + CH.tiles.SIZE * 0.5;
    this.homeX = this.x; this.homeY = this.y;
    this.vx = 0; this.vy = 0;
    this.w = this.size * 0.8; this.h = this.size * 0.8;

    this.fake = spec.t === 'fake';
    this.hidden = !!spec.hidden;
    this.vaulted = !!spec.vaulted;
    this.caged = !!spec.caged;
    this.collected = false;
    this.gone = false;              // stolen and carried off screen
    this.carriedBy = null;
    this.bob = Math.random() * 6.28;
    this.flash = 0;
    this.loose = false;             // dropped, obeys gravity
  }

  Cheese.prototype.rect = function () {
    return { x: this.x - this.w / 2, y: this.y - this.h / 2, w: this.w, h: this.h };
  };

  Cheese.prototype.visible = function (champ) {
    if (this.collected || this.gone) return false;
    if (this.vaulted && !this.world.vaultOpen) return false;
    if (this.hidden && champ && champ.superSniffer <= 0) return false;
    return true;
  };

  Cheese.prototype.update = function (dt) {
    this.anim.update(dt);
    this.bob += dt * 2.4;
    if (this.flash > 0) this.flash -= dt;

    if (this.carriedBy) {
      this.x = this.carriedBy.x + this.carriedBy.w / 2;
      this.y = this.carriedBy.y + 10;
      return;
    }
    if (this.loose) {
      this.vy += CH.physics.GRAVITY * 0.5 * dt;
      const body = { x: this.x - this.w / 2, y: this.y - this.h / 2,
                     w: this.w, h: this.h, vx: this.vx, vy: this.vy,
                     grounded: false };
      CH.physics.step(body, dt, this.world.grid, {});
      this.x = body.x + this.w / 2;
      this.y = body.y + this.h / 2;
      this.vx = body.vx; this.vy = body.vy;
      if (body.grounded) { this.loose = false; this.vx = 0; this.vy = 0; }
      if (CH.physics.fellOut(body)) this.gone = true;
    }
  };

  Cheese.prototype.draw = function (champ) {
    if (this.collected || this.gone) return;
    const key = this.anim.key();
    if (!key) return;

    const hiddenNow = this.hidden && champ.superSniffer <= 0;
    const vaultedNow = this.vaulted && !this.world.vaultOpen;
    if (vaultedNow) return;

    const scale = CH.tiles.SIZE / 96;
    const y = this.y + Math.sin(this.bob) * 5;
    const opts = { scale: scale, ax: 0.5, ay: 0.5 };

    if (hiddenNow) return;                       // truly invisible until sniffed
    if (this.hidden) opts.alpha = 0.85;          // revealed by Super Sniffer

    if (this.fake && champ.superSniffer > 0) {
      // Super Sniffer makes fakes flash so they can be avoided
      opts.alpha = 0.5 + 0.5 * Math.abs(Math.sin(this.bob * 4));
    }
    CH.render.sprite(key, this.x, y, opts);

    if (this.flash > 0) {
      const ctx = CH.render.ctx;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = this.flash * 2;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(this.x, y, this.size * 0.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  };

  // --- chain multiplier -----------------------------------------------------

  function Chain() { this.count = 0; this.timer = 0; }
  Chain.prototype.hit = function () {
    this.count = this.timer > 0 ? this.count + 1 : 1;
    this.timer = CHAIN_WINDOW;
    return this.multiplier();
  };
  Chain.prototype.multiplier = function () {
    return Math.min(8, 1 + Math.floor((this.count - 1) / 2));
  };
  Chain.prototype.update = function (dt) {
    if (this.timer > 0) {
      this.timer -= dt;
      if (this.timer <= 0) this.count = 0;
    }
  };

  Cheese.EFFECTS = EFFECTS;
  Cheese.Chain = Chain;
  Cheese.CHAIN_WINDOW = CHAIN_WINDOW;
  return Cheese;
})();
