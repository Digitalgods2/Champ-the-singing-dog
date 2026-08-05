/* boss.js -- The Great Nutbrain.
 *
 * No health bar. The boss guards the moon-cheese vault with three switches and
 * a stream of minions, and every gas-cloud hit makes it panic and bark a wrong
 * order at its own defences -- which is what actually flips a switch. Land
 * enough hits and it unlocks its own vault.
 */
window.CH = window.CH || {};

CH.Boss = (function () {
  'use strict';

  const U = CH.util;
  const CONFUSIONS_TO_OPEN = 3;

  function Boss(world, spec) {
    this.world = world;
    const cell = CH.assets.meta().boss.cell;
    const scale = (CH.tiles.SIZE / 96) * 0.8;
    this.w = cell[0] * scale * 0.55;
    this.h = cell[1] * scale * 0.75;
    this.x = spec.col * CH.tiles.SIZE - this.w / 2;
    this.y = CH.tiles.tileY(spec.row) + CH.tiles.SIZE - this.h;
    this.scale = scale;
    this.vx = 0; this.vy = 0;
    this.grounded = false;
    this.facing = -1;

    this.anim = new U.Anim(CH.assets.anims('boss'));
    this.anim.play('idle');

    this.confusions = 0;
    this.confusedT = 0;
    this.dead = false;
    this.phaseT = 2.5;
    this.phase = 0;
    this.hitCool = 0;
    this.laughT = 4;
  }

  Boss.prototype.rect = function () {
    return { x: this.x, y: this.y, w: this.w, h: this.h };
  };

  /** A gas cloud reached it: panic, misfire an order, unlock a switch. */
  Boss.prototype.onGasHit = function () {
    if (this.hitCool > 0 || this.dead) return;
    this.hitCool = 1.2;
    this.confusions++;
    this.confusedT = 2.6;
    this.anim.play('confused', true);
    CH.audio.play('boss_confused');
    CH.render.shake(20, 0.4);
    this.world.message('NUTBRAIN CONFUSED!');
    this.world.award(500, this.x + this.w / 2, this.y, 'WRONG ORDER!');

    // the boss flips one of its own switches by mistake
    const sw = this.world.switches.find(function (s) { return !s.on; });
    if (sw) {
      sw.on = true;
      CH.audio.play('switch');
      this.world.particles.burst(sw.x, sw.y - 60, 'star', 10, {});
    }

    if (this.confusions >= CONFUSIONS_TO_OPEN && !this.world.vaultOpen) {
      this.world.openVault();
    }
  };

  Boss.prototype.update = function (dt) {
    if (this.dead) return;
    const world = this.world;
    const champ = world.champ;

    if (this.hitCool > 0) this.hitCool -= dt;
    if (this.confusedT > 0) {
      this.confusedT -= dt;
      this.anim.play('confused');
      this.vx = U.approach(this.vx, 0, 700 * dt);
      CH.physics.step(this, dt, world.grid, {});
      this.anim.update(dt);
      return;
    }

    this.anim.play('idle');
    this.laughT -= dt;
    if (this.laughT <= 0) {
      this.laughT = 6 + Math.random() * 4;
      CH.audio.play('boss_laugh', { volume: 0.5 });
    }

    // paces back and forth in front of the vault
    this.vx = this.facing * 120;
    if (this.x < CH.tiles.SIZE * 4) this.facing = 1;
    if (this.x + this.w > CH.tiles.SIZE * 16) this.facing = -1;

    // cycles through its defences
    this.phaseT -= dt;
    if (this.phaseT <= 0) {
      this.phase = (this.phase + 1) % 4;
      this.phaseT = 3.5 + Math.random() * 1.5;
      this.doPhase();
    }

    CH.physics.step(this, dt, world.grid, {});
    CH.physics.clampToWorld(this);
    this.anim.update(dt);

    if (!champ.dead && champ.invuln <= 0 && U.aabb(this.rect(), champ.rect())) {
      champ.hurt(1);
    }
  };

  Boss.prototype.doPhase = function () {
    const world = this.world;
    const cx = this.x + this.w / 2;
    switch (this.phase) {
      case 0:
        // giant rolling acorn
        world.message('ROLLING ACORN!');
        world.spawnAcorn(cx, this.y + 40, this.facing * 380, -160, true);
        break;
      case 1:
        // send in a minion
        world.spawnSquirrel({ t: 'sneaky', col: this.facing > 0 ? 2 : 17, row: 8 });
        world.message('SQUIRREL ATTACK!');
        break;
      case 2:
        // scramble the signs
        world.scrambleSigns();
        world.message('NUTBRAIN CHANGES THE SIGNS!');
        break;
      case 3:
        world.spawnSquirrel({ t: 'tosser', col: this.facing > 0 ? 3 : 16, row: 4 });
        break;
    }
  };

  Boss.prototype.draw = function () {
    const key = this.anim.key();
    if (!key) return;
    CH.render.sprite(key, this.x + this.w / 2, this.y + this.h, {
      scale: this.scale, ax: 0.5, ay: 1, flip: this.facing > 0
    });

    // progress pips instead of a health bar
    const n = CONFUSIONS_TO_OPEN;
    const cx = this.x + this.w / 2;
    for (let i = 0; i < n; i++) {
      const x = cx - (n - 1) * 22 + i * 44;
      CH.render.roundRect(x - 14, this.y - 46, 28, 28, 8,
                          i < this.confusions ? '#FFD21E' : 'rgba(0,0,0,0.5)',
                          '#130E1E', 3);
    }
  };

  Boss.CONFUSIONS_TO_OPEN = CONFUSIONS_TO_OPEN;
  return Boss;
})();
