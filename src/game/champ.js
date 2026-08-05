/* champ.js -- the player character.
 *
 * Handles movement, ladders, the gas-cloud attack, the sniff/bark interaction,
 * Super Sniffer mode, and the nose meter that pulses faster as cheese gets
 * closer.
 *
 * Champ is deliberately forgiving to control: coyote time after leaving a
 * ledge, a jump buffer before landing, and air control. Being distracted by a
 * squirrel changes his expression but never takes away input.
 */
window.CH = window.CH || {};

CH.Champ = (function () {
  'use strict';

  const U = CH.util;

  const WALK = 400;
  const RUN = 660;
  const ACCEL = 3200;
  const FRICTION = 3600;
  const AIR_ACCEL = 1900;
  const JUMP_V = -1290;
  const CLIMB_V = 330;
  const COYOTE = 0.12;
  const JUMP_BUFFER = 0.13;
  const GAS_COOLDOWN = 1.15;
  const JET_COOLDOWN = 2.0;
  const JET_RECOIL_X = 980;
  const JET_RECOIL_Y = -560;
  const JET_ROCKET_Y = -1580;   // firing straight down: a proper rocket jump
  const INVULN = 1.4;
  const MAX_FLUSTER = 3;
  const AUTO_AIM_RANGE = 760;   // how far J will look for a target

  function Champ(world, col, row) {
    this.world = world;
    this.w = 86; this.h = 116;
    this.x = col * CH.tiles.SIZE + (CH.tiles.SIZE - this.w) / 2;
    this.y = CH.tiles.tileY(row) + CH.tiles.SIZE - this.h;
    this.vx = 0; this.vy = 0;
    this.grounded = false; this.onOneway = false;
    this.facing = 1;

    this.anim = new U.Anim(CH.assets.anims('champ'));
    this.anim.play('idle');

    this.coyote = 0;
    this.jumpBuffer = 0;
    this.onLadder = false;
    this.gasCooldown = 0;
    this.gasType = 'green';
    this.gasCharges = 1;
    this.jetCharges = 0;        // fuelled by red gorgonzola
    this.fromJump = false;      // gates the variable-jump-height cut
    this.jetCooldown = 0;
    this.invuln = 0;
    this.fluster = MAX_FLUSTER;
    this.superSniffer = 0;
    this.distracted = 0;
    this.dizzy = 0;
    this.actionLock = 0;      // brief animation lock for bark/gas/eat
    this.state = 'idle';
    this.nosePulse = 0;
    this.noseHeat = 0;        // 0..1, how close the nearest cheese is
    this.carrying = null;
    this.dead = false;
    this.celebrating = 0;
    this.singing = false;
    this.digTimer = 0;
    this.stepPhase = 0;
  }

  Champ.prototype.centerX = function () { return this.x + this.w / 2; };
  Champ.prototype.centerY = function () { return this.y + this.h / 2; };

  Champ.prototype.rect = function () {
    return { x: this.x, y: this.y, w: this.w, h: this.h };
  };

  /** Where a gas cloud should appear -- behind him, at tail height. */
  Champ.prototype.tailPoint = function () {
    return { x: this.centerX() - this.facing * 62, y: this.y + this.h * 0.42 };
  };

  Champ.prototype.hurt = function (amount) {
    if (this.invuln > 0 || this.dead) return false;
    this.fluster -= (amount || 1);
    this.invuln = INVULN;
    this.actionLock = 0.35;
    this.state = 'hurt';
    this.anim.play('hurt', true);
    this.vy = -520;
    this.vx = -this.facing * 380;
    CH.audio.play('dizzy', { volume: 0.6 });
    CH.render.shake(14, 0.25);
    if (this.fluster <= 0) { this.die(); return true; }
    return false;
  };

  Champ.prototype.die = function () {
    if (this.dead) return;
    this.dead = true;
    this.state = 'dizzy';
    this.anim.play('dizzy', true);
    this.vy = -700;
    CH.audio.play('life_lost');
  };

  Champ.prototype.distract = function () {
    // Never removes control -- only changes his expression for a moment.
    if (this.distracted <= 0) this.distracted = 0.45;
  };

  /** Red gorgonzola tops up the jet tank. */
  Champ.prototype.giveJet = function (charges) {
    this.jetCharges = Math.min(9, this.jetCharges + (charges || 3));
    this.jetCooldown = 0;
    CH.audio.play('gorgonzola');
  };

  Champ.prototype.giveGas = function (type, charges) {
    this.gasType = type;
    this.gasCharges = charges || 3;
    this.gasCooldown = 0;
    CH.audio.play('gas_upgrade');
  };

  Champ.prototype.startSuperSniffer = function (seconds) {
    this.superSniffer = Math.max(this.superSniffer, seconds || 12);
  };

  // --------------------------------------------------------------------------

  Champ.prototype.update = function (dt, input) {
    const world = this.world;
    const grid = world.grid;

    if (this.dead) {
      this.vy += CH.physics.GRAVITY * dt * 0.6;
      this.y += this.vy * dt;
      this.anim.update(dt);
      return;
    }

    if (this.invuln > 0) this.invuln -= dt;
    if (this.distracted > 0) this.distracted -= dt;
    if (this.actionLock > 0) this.actionLock -= dt;
    if (this.gasCooldown > 0) this.gasCooldown -= dt;
    if (this.jetCooldown > 0) this.jetCooldown -= dt;
    if (this.superSniffer > 0) {
      this.superSniffer -= dt;
      if (this.superSniffer <= 0) world.message('SUPER SNIFFER OFF');
    }

    if (this.singing || this.celebrating > 0) {
      if (this.celebrating > 0) this.celebrating -= dt;
      this.anim.play(this.singing ? 'sing' : 'celebrate');
      this.anim.update(dt);
      return;
    }

    const speedBoost = this.superSniffer > 0 ? 1.14 : 1;
    const dir = input.axis();
    const up = input.held('up'), down = input.held('down');

    // --- ladders ------------------------------------------------------------
    const cx = this.centerX();
    const onLadderTile = CH.tiles.isLadder(grid, CH.tiles.colAt(cx),
                                           CH.tiles.rowAt(this.centerY()));
    const ladderBelow = CH.tiles.isLadder(grid, CH.tiles.colAt(cx),
                                          CH.tiles.rowAt(this.y + this.h + 6));

    if (!this.onLadder && onLadderTile && (up || (down && !this.grounded))) {
      this.onLadder = true;
    }
    if (this.onLadder && down && this.grounded && !ladderBelow) this.onLadder = false;
    if (this.onLadder && !onLadderTile && !ladderBelow) this.onLadder = false;

    if (this.onLadder) {
      // snap to the ladder centre so climbing feels locked-on
      const lx = CH.tiles.colAt(cx) * CH.tiles.SIZE + CH.tiles.SIZE / 2;
      this.x = U.damp(this.x, lx - this.w / 2, 18, dt);
      this.vy = (down ? 1 : 0) * CLIMB_V - (up ? 1 : 0) * CLIMB_V;
      this.vx = dir * WALK * 0.45;
      CH.physics.moveX(this, this.vx * dt, grid);
      CH.physics.moveY(this, this.vy * dt, grid, true);
      if (Math.abs(this.vy) > 1) {
        this.state = 'climb';
        CH.audio.play('climb', { throttle: 0.24, volume: 0.35 });
      }
      this.anim.play('climb');
      if (input.pressed('jump')) { this.onLadder = false; this.vy = JUMP_V * 0.8; }
      this.postUpdate(dt);
      return;
    }

    // --- ground movement ----------------------------------------------------
    const target = dir * (input.held('act') ? WALK : RUN) * speedBoost;
    const a = this.grounded ? ACCEL : AIR_ACCEL;
    if (dir !== 0) {
      this.vx = U.approach(this.vx, target, a * dt);
      this.facing = dir;
    } else if (this.grounded) {
      this.vx = U.approach(this.vx, 0, FRICTION * dt);
    }

    // --- jump ---------------------------------------------------------------
    if (this.grounded) this.coyote = COYOTE; else if (this.coyote > 0) this.coyote -= dt;
    if (input.pressed('jump')) this.jumpBuffer = JUMP_BUFFER;
    else if (this.jumpBuffer > 0) this.jumpBuffer -= dt;

    const dropThrough = down && this.onOneway && input.pressed('jump');
    if (this.jumpBuffer > 0 && this.coyote > 0 && !dropThrough) {
      this.vy = JUMP_V;
      this.coyote = 0;
      this.jumpBuffer = 0;
      this.grounded = false;
      CH.audio.play('jump', { volume: 0.55 });
      this.anim.play('jump', true);
      this.state = 'jump';
      this.fromJump = true;
    }
    // Variable jump height -- releasing the button cuts the rise short. This
    // must only apply to actual jumps: applying it to jet recoil (or any other
    // launch) would silently swallow the kick.
    if (this.fromJump && !input.held('jump') && this.vy < -700) {
      this.vy = -700;
      this.fromJump = false;
    }

    const wasGrounded = this.grounded;
    CH.physics.step(this, dt, grid, { dropThrough: down });
    CH.physics.clampToWorld(this);
    if (this.grounded) this.fromJump = false;
    if (!wasGrounded && this.grounded) {
      CH.audio.play('land', { volume: 0.4, throttle: 0.1 });
    }

    // --- actions ------------------------------------------------------------
    if (input.pressed('gas')) this.tryGas();
    if (input.pressed('gasAuto')) this.tryGas(true);
    if (input.pressed('jet')) { this.pendingJetDown = down; this.tryJet(); }

    if (input.pressed('act')) {
      if (down && this.grounded) this.startDig();
      else this.barkOrSniff();
    }

    if (this.digTimer > 0) {
      this.digTimer -= dt;
      this.state = 'dig';
      if (this.digTimer <= 0) this.world.finishDig(this);
    }

    this.postUpdate(dt);
  };

  Champ.prototype.postUpdate = function (dt) {
    this.updateNose(dt);
    this.chooseAnim();
    this.anim.update(dt);

    // footsteps
    if (this.grounded && Math.abs(this.vx) > 60 && !this.onLadder) {
      this.stepPhase += Math.abs(this.vx) * dt;
      if (this.stepPhase > 150) {
        this.stepPhase = 0;
        CH.audio.play(Math.random() < 0.5 ? 'step_a' : 'step_b',
                      { volume: 0.28, throttle: 0.06 });
      }
    }
  };

  /** The nose flashes brighter and faster the closer the nearest cheese is. */
  Champ.prototype.updateNose = function (dt) {
    let best = 1e9;
    const list = this.world.cheese;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (c.collected || c.fake) continue;
      if (c.hidden && this.superSniffer <= 0) {
        // hidden cheese still registers on the nose -- that is the hint
        best = Math.min(best, U.dist(this.centerX(), this.centerY(), c.x, c.y) * 1.15);
        continue;
      }
      best = Math.min(best, U.dist(this.centerX(), this.centerY(), c.x, c.y));
    }
    const heat = best > 900 ? 0 : U.clamp(1 - best / 900, 0, 1);
    this.noseHeat = U.damp(this.noseHeat, heat, 6, dt);
    this.nosePulse += dt * (2 + this.noseHeat * 16);
  };

  Champ.prototype.chooseAnim = function () {
    if (this.actionLock > 0 && (this.state === 'bark' || this.state === 'gas' ||
                                this.state === 'hurt' || this.state === 'eat')) {
      this.anim.play(this.state);
      return;
    }
    if (this.digTimer > 0) { this.anim.play('dig'); return; }
    if (this.onLadder) { this.anim.play('climb'); return; }

    if (!this.grounded) {
      this.anim.play(this.vy < 0 ? 'jump' : 'jump');
      this.state = 'jump';
      return;
    }
    if (this.distracted > 0) { this.anim.play('distracted'); this.state = 'distracted'; return; }
    const sp = Math.abs(this.vx);
    if (sp > RUN * 0.55) { this.anim.play('run'); this.state = 'run'; }
    else if (sp > 40) { this.anim.play(this.carrying ? 'carry' : 'walk'); this.state = 'walk'; }
    else if (this.noseHeat > 0.55) { this.anim.play('sniff'); this.state = 'sniff'; }
    else { this.anim.play('idle'); this.state = 'idle'; }
  };

  /**
   * The cloud always vents backward, so hitting something in front means
   * turning around first. `autoAim` does that turn for you: it finds the
   * nearest enemy and points Champ *away* from it, so the puff lands in their
   * face. Manual aiming is still there on Z for anyone who prefers it.
   */
  Champ.prototype.aimAwayFromNearestEnemy = function () {
    const world = this.world;
    let best = null, bestD = 1e9;
    for (let i = 0; i < world.squirrels.length; i++) {
      const s = world.squirrels[i];
      if (s.dead) continue;
      const d = U.dist(s.centerX(), s.centerY(), this.centerX(), this.centerY());
      if (d < bestD) { bestD = d; best = { x: s.centerX() }; }
    }
    if (world.boss && !world.boss.dead) {
      const bx = world.boss.x + world.boss.w / 2;
      const by = world.boss.y + world.boss.h / 2;
      const d = U.dist(bx, by, this.centerX(), this.centerY());
      if (d < bestD) { bestD = d; best = { x: bx }; }
    }
    // Out of range: leave him facing where the player pointed him.
    if (!best || bestD > AUTO_AIM_RANGE) return false;

    const dir = U.sign(best.x - this.centerX());
    if (dir !== 0) this.facing = -dir;      // tail toward the target
    return true;
  };

  Champ.prototype.tryGas = function (autoAim) {
    if (this.gasCooldown > 0) return;
    if (autoAim) this.aimAwayFromNearestEnemy();
    this.gasCooldown = GAS_COOLDOWN * (this.superSniffer > 0 ? 0.7 : 1);
    this.actionLock = 0.32;
    this.state = 'gas';
    this.anim.play('gas', true);
    const p = this.tailPoint();
    this.world.spawnGas(p.x, p.y, this.gasType, this.superSniffer > 0);
    CH.audio.play('gas');
    if (this.gasCharges > 1) {
      this.gasCharges--;
      if (this.gasCharges <= 0) this.gasType = 'green';
    } else if (this.gasType !== 'green') {
      this.gasType = 'green';
    }
  };

  /**
   * Fire the jet. It blasts backward, so the recoil throws Champ forward and
   * up -- that kick is deliberate, and is what makes the jet worth hunting
   * for as a way to reach cheese that is otherwise out of reach.
   */
  Champ.prototype.tryJet = function () {
    if (this.jetCooldown > 0) return;
    if (this.jetCharges <= 0) {
      CH.audio.play('jet_empty', { volume: 0.5, throttle: 0.3 });
      this.world.message('NO JET FUEL');
      return;
    }
    this.jetCharges--;
    this.jetCooldown = JET_COOLDOWN;
    this.actionLock = 0.42;
    this.state = 'gas';
    this.anim.play('gas', true);

    const down = this.world.game && this.pendingJetDown;
    const p = down
      ? { x: this.centerX(), y: this.y + this.h - 6 }
      : this.tailPoint();
    // 0 = right, PI = left, PI/2 = straight down
    const angle = down ? Math.PI / 2 : (this.facing > 0 ? Math.PI : 0);
    this.world.spawnJet(p.x, p.y, angle, this.superSniffer > 0);

    // Recoil is always opposite the stream. Fired downward it becomes a
    // rocket jump, which is the main reason to go hunting for gorgonzola.
    if (down) {
      this.vy = JET_ROCKET_Y;
      this.vx *= 0.6;
      this.world.message('ROCKET JUMP!');
    } else {
      this.vx = this.facing * JET_RECOIL_X;
      this.vy = Math.min(this.vy, JET_RECOIL_Y);
      this.world.message('JET BLAST!');
    }
    this.grounded = false;
    this.coyote = 0;
    this.fromJump = false;      // the recoil is not a jump; do not cut it short
    CH.audio.play('jet');
  };

  Champ.prototype.barkOrSniff = function () {
    this.actionLock = 0.3;
    this.state = 'bark';
    this.anim.play('bark', true);
    CH.audio.play('bark');
    this.world.onBark(this);
  };

  Champ.prototype.startDig = function () {
    if (this.digTimer > 0) return;
    this.digTimer = 0.6;
    this.state = 'dig';
    this.anim.play('dig', true);
    CH.audio.play('dig', { throttle: 0.2 });
  };

  Champ.prototype.eat = function () {
    this.actionLock = 0.5;
    this.state = 'eat';
    this.anim.play('eat', true);
  };

  Champ.prototype.celebrate = function (seconds) {
    this.celebrating = seconds || 1.6;
    this.anim.play('celebrate', true);
    CH.audio.play('celebrate');
  };

  // --------------------------------------------------------------------------

  Champ.prototype.draw = function () {
    const key = this.anim.key();
    if (!key) return;
    // blink while invulnerable
    if (this.invuln > 0 && Math.floor(this.invuln * 14) % 2 === 0) return;

    const scale = CH.tiles.SIZE / 96;
    const opts = { flip: this.facing < 0, scale: scale, ax: 0.5, ay: 1 };
    if (this.superSniffer > 0) {
      CH.render.spriteGlow(key, this.centerX(), this.y + this.h, opts, '#FFD21E', 0.35);
    } else {
      CH.render.sprite(key, this.centerX(), this.y + this.h, opts);
    }

    // nose pulse ring
    if (this.noseHeat > 0.12 && !this.onLadder) {
      const ctx = CH.render.ctx;
      const p = (Math.sin(this.nosePulse * 4) + 1) / 2;
      const r = 16 + p * 22 * this.noseHeat;
      const nx = this.centerX() + this.facing * 74;
      const ny = this.y + 30;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = this.noseHeat * (0.35 + p * 0.4);
      ctx.strokeStyle = this.noseHeat > 0.7 ? '#FFD21E' : '#FF7A18';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(nx, ny, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  };

  Champ.MAX_FLUSTER = MAX_FLUSTER;
  Champ.GAS_COOLDOWN = GAS_COOLDOWN;
  Champ.JET_COOLDOWN = JET_COOLDOWN;
  return Champ;
})();
