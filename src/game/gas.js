/* gas.js -- Champ's gas-cloud attack and the Jet Blast.
 *
 * Two weapons with deliberately different feel:
 *
 *   CLOUD  A puff expands behind Champ over about a second. Squirrels touching
 *          it are stunned immediately and accumulate "dose"; enough dose
 *          defeats them. A glancing hit only stuns, so aiming matters.
 *
 *   JET    Fuelled by red gorgonzola. A focused stream fires backward roughly
 *          five tiles, pierces everything in its path and defeats it outright,
 *          and kicks Champ forward hard enough to use as a movement tool.
 *          Limited charges and a long cooldown keep it a treat, not a crutch.
 *
 * Friendly animals are never affected by either.
 */
window.CH = window.CH || {};

CH.Gas = (function () {
  'use strict';

  const LIFETIME = 1.0;
  const STEPS = 5;
  const DOSE_TO_DEFEAT = 0.45;

  const KINDS = {
    green:   { radius: 132, effect: 'defeat' },
    blue:    { radius: 132, effect: 'freeze', freeze: 3.5 },
    yellow:  { radius: 140, effect: 'drop' },
    purple:  { radius: 148, effect: 'confuse', confuse: 4.0 },
    rainbow: { radius: 210, effect: 'defeat', screenWide: true }
  };

  function Gas(world, x, y, kind, boosted) {
    this.world = world;
    this.x = x; this.y = y;
    this.kind = KINDS[kind] ? kind : 'green';
    this.spec = KINDS[this.kind];
    this.t = 0;
    this.life = LIFETIME;
    this.maxRadius = this.spec.radius * (boosted ? 1.35 : 1);
    this.dead = false;
    this.combo = 0;
    this.hitIds = {};
  }

  Gas.prototype.radius = function () {
    const p = Math.min(1, this.t / (this.life * 0.55));
    return this.maxRadius * (0.35 + 0.65 * this.easeOut(p));
  };

  Gas.prototype.easeOut = function (p) { return 1 - Math.pow(1 - p, 3); };

  Gas.prototype.update = function (dt) {
    this.t += dt;
    if (this.t >= this.life) { this.dead = true; return; }

    const r = this.radius();
    const squirrels = this.world.squirrels;
    for (let i = 0; i < squirrels.length; i++) {
      const s = squirrels[i];
      if (s.dead) continue;
      const d = CH.util.dist(this.x, this.y, s.x + s.w / 2, s.y + s.h / 2);
      if (d > r) continue;

      const depth = 1 - d / r;
      s.stun(Math.max(s.stunTimer, 1.2));
      s.dose = (s.dose || 0) + depth * dt * 2.6;

      if (this.spec.effect === 'freeze') s.freeze(this.spec.freeze);
      if (this.spec.effect === 'confuse') s.confuse(this.spec.confuse);
      if (this.spec.effect === 'drop' && s.carrying) {
        s.dropCheese();
        if (!this.hitIds[s.id]) {
          this.hitIds[s.id] = true;
          this.world.award(500, s.x + s.w / 2, s.y, 'DROPPED!');
        }
      }

      if (s.dose >= DOSE_TO_DEFEAT && this.spec.effect !== 'freeze') {
        this.combo++;
        this.world.defeatSquirrel(s, this.combo);
      }
    }

    if (this.world.boss && !this.world.boss.dead) {
      const b = this.world.boss;
      const d = CH.util.dist(this.x, this.y, b.x + b.w / 2, b.y + b.h / 2);
      if (d < r + 40 && !this.hitIds.boss) {
        this.hitIds.boss = true;
        b.onGasHit();
      }
    }
  };

  Gas.prototype.draw = function () {
    const meta = CH.assets.anims('gas')[this.kind];
    if (!meta) return;
    const p = Math.min(0.999, this.t / this.life);
    const idx = Math.min(STEPS - 1, Math.floor(p * STEPS));
    const key = meta.frames[idx];
    const scale = (this.radius() * 2) / 224;
    // Capped well below opaque: the cloud has to read as a puff without
    // hiding Champ or the squirrel it is landing on.
    const alpha = (1 - Math.pow(p, 2.2)) * 0.62;
    const ctx = CH.render.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha * 0.35;
    CH.render.sprite(key, this.x, this.y, { scale: scale, ax: 0.5, ay: 0.5 });
    ctx.restore();
    CH.render.sprite(key, this.x, this.y,
                     { scale: scale, ax: 0.5, ay: 0.5, alpha: alpha });
  };

  Gas.KINDS = KINDS;
  Gas.LIFETIME = LIFETIME;
  return Gas;
})();


CH.Jet = (function () {
  'use strict';

  const LIFE = 0.55;
  const LENGTH = 5 * 96;        // five tiles of reach
  const NOZZLE_HALF = 22;       // half-height at Champ's tail
  const MOUTH_HALF = 96;        // half-height at the far end
  const SPRITE_W = 520;

  /**
   * @param angle radians the stream travels, away from Champ.
   *              0 = right, PI = left, PI/2 = straight down.
   */
  function Jet(world, x, y, angle, boosted) {
    this.world = world;
    this.x = x; this.y = y;
    this.angle = angle;
    this.ux = Math.cos(angle);
    this.uy = Math.sin(angle);
    this.t = 0;
    this.life = LIFE;
    this.length = LENGTH * (boosted ? 1.25 : 1);
    this.dead = false;
    this.combo = 0;
    this.hit = {};
    this.anim = 0;
    CH.render.shake(22, 0.35);
    CH.render.flash('#FF7A18', 0.1);
  }

  /** Half-height of the cone at distance `along` from the nozzle. */
  Jet.prototype.halfAt = function (along) {
    const k = CH.util.clamp(along / this.length, 0, 1);
    return NOZZLE_HALF + (MOUTH_HALF - NOZZLE_HALF) * k;
  };

  /** Project the point onto the stream axis, then test the cone's width. */
  Jet.prototype.contains = function (px, py) {
    const dx = px - this.x, dy = py - this.y;
    const along = dx * this.ux + dy * this.uy;
    if (along < -20 || along > this.length) return false;
    const across = Math.abs(-dx * this.uy + dy * this.ux);
    return across <= this.halfAt(along);
  };

  Jet.prototype.update = function (dt) {
    this.t += dt;
    this.anim += dt * 16;
    if (this.t >= this.life) { this.dead = true; return; }

    // Only the first half of the stream's life is lethal; after that it is
    // just dissipating gas, which stops it double-hitting late spawns.
    if (this.t > this.life * 0.65) return;

    const squirrels = this.world.squirrels;
    for (let i = 0; i < squirrels.length; i++) {
      const s = squirrels[i];
      if (s.dead || this.hit[s.id]) continue;
      if (!this.contains(s.x + s.w / 2, s.y + s.h / 2)) continue;
      this.hit[s.id] = true;
      this.combo++;
      // the jet defeats outright -- no dose to accumulate
      this.world.defeatSquirrel(s, this.combo);
    }

    // acorns in flight are blown out of the air
    const acorns = this.world.acorns;
    for (let i = 0; i < acorns.length; i++) {
      const a = acorns[i];
      if (a.dead) continue;
      if (this.contains(a.x + a.w / 2, a.y + a.h / 2)) {
        a.dead = true;
        this.world.particles.burst(a.x, a.y, 'puff', 5, {});
      }
    }

    if (this.world.boss && !this.world.boss.dead && !this.hit.boss) {
      const b = this.world.boss;
      if (this.contains(b.x + b.w / 2, b.y + b.h / 2)) {
        this.hit.boss = true;
        // a jet rattles the boss twice as hard as a puff
        b.onGasHit();
        b.hitCool = 0;
        b.onGasHit();
      }
    }
  };

  Jet.prototype.draw = function () {
    const meta = CH.assets.anims('gas').jet;
    if (!meta) return;
    const p = Math.min(0.999, this.t / this.life);
    const key = meta.frames[Math.floor(this.anim) % meta.frames.length];

    // The sprite is authored pointing right; rotating about the nozzle lets one
    // sheet serve every firing direction.
    const grow = CH.util.clamp(this.t / (this.life * 0.25), 0, 1);
    const len = this.length * (0.35 + 0.65 * (1 - Math.pow(1 - grow, 3)));
    const scale = len / SPRITE_W;
    const alpha = (1 - Math.pow(p, 2.0)) * 0.9;
    const opts = { scale: scale, ax: 0, ay: 0.5, rot: this.angle };

    const ctx = CH.render.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha * 0.45;
    CH.render.sprite(key, this.x, this.y, opts);
    ctx.restore();
    CH.render.sprite(key, this.x, this.y,
                     { scale: scale, ax: 0, ay: 0.5, rot: this.angle, alpha: alpha });
  };

  Jet.LIFE = LIFE;
  Jet.LENGTH = LENGTH;
  return Jet;
})();
