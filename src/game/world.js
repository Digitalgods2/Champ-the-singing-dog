/* world.js -- stage state and the rules that connect every system.
 *
 * Owns the tile grid and all live entities, runs the update order, resolves
 * collisions between Champ and everything else, and decides when a stage ends.
 *
 * Completion rule: a stage ends once every piece of cheese is *resolved* --
 * collected, stolen away, or destroyed. Because a squirrel carrying cheese off
 * screen still resolves it, no combination of enemy behaviour can leave the
 * player stuck with an uncompletable stage.
 */
window.CH = window.CH || {};

CH.World = (function () {
  'use strict';

  const U = CH.util;

  function World(game, stageIndex, loop) {
    this.game = game;
    this.stageIndex = stageIndex;
    this.loop = loop || 0;
    this.diff = CH.levels.difficulty(this.loop);
    this.def = CH.levels.get(stageIndex);

    this.grid = CH.tiles.parse(this.def.map);
    this.baseGrid = this.def.map.slice();

    this.champ = new CH.Champ(this, this.def.start.col, this.def.start.row);
    this.cheese = [];
    this.squirrels = [];
    this.friends = [];
    this.gas = [];
    this.acorns = [];
    this.switches = [];
    this.elevators = [];
    this.signs = [];
    this.chutes = [];
    this.machines = [];
    this.holes = [];
    this.particles = new CH.props.Particles();
    this.chain = new CH.Cheese.Chain();

    this.boss = null;
    this.vaultOpen = false;
    this.performance = null;
    this.time = this.def.time * this.diff.time;
    this.animT = 0;
    this.messages = [];
    this.dangerT = 0;
    this.complete = false;
    this.completeT = 0;
    this.totalCheese = 0;
    this.collectedCheese = 0;
    this.secretsFound = 0;
    this.startTime = this.time;

    // Rewards advance only when Champ personally secures cheese. Their state
    // lives on the World so it survives respawns and cannot be claimed twice.
    const rewards = this.def.rewards || {};
    this.lifeMilestones = (rewards.livesAt || []).slice();
    this.timeMilestones = (rewards.timeAt || []).map(function (r) {
      return { cheese: r.cheese, seconds: r.seconds };
    });
    this.lifeMilestoneIndex = 0;
    this.timeMilestoneIndex = 0;

    this.build();
  }

  World.prototype.build = function () {
    const self = this;
    const d = this.def;

    (d.cheese || []).forEach(function (c) {
      const item = new CH.Cheese(self, c);
      self.cheese.push(item);
      if (!item.fake) self.totalCheese++;
    });

    // extra fakes on later loops
    for (let i = 0; i < this.diff.fakes; i++) {
      const c = d.cheese[i % d.cheese.length];
      this.cheese.push(new CH.Cheese(this, { t: 'fake', col: (c.col + 3) % 19, row: c.row }));
    }

    (d.squirrels || []).forEach(function (s) { self.spawnSquirrel(s); });
    (d.friends || []).forEach(function (f) { self.friends.push(new CH.Friend(self, f)); });

    (d.props || []).forEach(function (p) {
      switch (p.kind) {
        case 'switch':   self.switches.push(new CH.props.Switch(self, p)); break;
        case 'elevator': self.elevators.push(new CH.props.Elevator(self, p)); break;
        case 'sign':     self.signs.push(new CH.props.Sign(self, p)); break;
        case 'chute':    self.chutes.push(new CH.props.Chute(self, p)); break;
        case 'machine':  self.machines.push(new CH.props.Machine(self, p)); break;
      }
    });

    // cache hole positions for squirrel escapes
    for (let r = 0; r < CH.tiles.ROWS; r++) {
      for (let c = 0; c < CH.tiles.COLS; c++) {
        if (CH.tiles.isHole(this.grid, c, r)) {
          this.holes.push({ x: (c + 0.5) * CH.tiles.SIZE,
                            y: CH.tiles.tileY(r) + CH.tiles.SIZE / 2, col: c, row: r });
        }
      }
    }
    // the level edges also count as escapes so a carrier is never trapped
    this.holes.push({ x: -60, y: CH.render.PLAY_Y + CH.render.PLAY_H - 100 });
    this.holes.push({ x: CH.tiles.COLS * CH.tiles.SIZE + 60,
                      y: CH.render.PLAY_Y + CH.render.PLAY_H - 100 });

    if (d.boss && d.bossSpawn) this.boss = new CH.Boss(this, d.bossSpawn);

    CH.audio.play('stage_start');
    this.message(d.hint || 'READY');
    this.announceProgressRewards();
  };

  World.prototype.spawnSquirrel = function (spec) {
    this.squirrels.push(new CH.Squirrel(this, spec));
  };

  // --- messages and score feedback -----------------------------------------

  World.prototype.message = function (str, seconds) {
    this.messages.push({ str: str, t: seconds || 2.0, max: seconds || 2.0 });
    if (this.messages.length > 3) this.messages.shift();
  };

  World.prototype.award = function (points, x, y, label) {
    const gained = this.game.score.add(points);
    if (x !== undefined && gained > 0) {
      this.particles.text(x, y, '+' + gained, '#FFD21E');
    }
    if (label) this.message(label);
    return gained;
  };

  World.prototype.penalise = function (points, x, y, label) {
    const lost = this.game.score.penalise(points);
    if (x !== undefined && lost > 0) this.particles.text(x, y, '-' + lost, '#F03028');
    if (label) this.message(label);
  };

  /** Tell the player what can be earned before the action begins. */
  World.prototype.announceProgressRewards = function () {
    if (this.lifeMilestones.length) {
      this.message('1UP AT ' + this.lifeMilestones.join(' / ') + ' CHEESE', 3.4);
    }
    if (this.timeMilestones.length) {
      this.message('COLLECT CHEESE FOR EXTRA TIME', 3.4);
    }
  };

  /** Grant every newly crossed cheese-progress milestone exactly once. */
  World.prototype.checkProgressRewards = function (c) {
    while (this.lifeMilestoneIndex < this.lifeMilestones.length &&
           this.collectedCheese >= this.lifeMilestones[this.lifeMilestoneIndex]) {
      this.lifeMilestoneIndex++;
      this.game.score.gainLife();
      this.particles.text(c.x, c.y - 70, '1UP', '#46D83C');
      this.message('EXTRA LIFE EARNED!', 3.0);
      CH.render.flash('#46D83C', 0.25);
    }

    while (this.timeMilestoneIndex < this.timeMilestones.length &&
           this.collectedCheese >= this.timeMilestones[this.timeMilestoneIndex].cheese) {
      const reward = this.timeMilestones[this.timeMilestoneIndex++];
      this.time += reward.seconds;
      this.startTime += reward.seconds;
      this.particles.text(c.x, c.y - 110, '+' + reward.seconds + ' SEC', '#5CE8FF');
      this.message('EXTENDED PLAY +' + reward.seconds + '!', 3.0);
      CH.audio.play('stage_start', { volume: 0.75 });
      CH.render.flash('#5CE8FF', 0.2);
    }
  };

  // --- cheese events --------------------------------------------------------

  World.prototype.collect = function (c) {
    if (c.collected) return;

    if (c.fake) {
      c.collected = true;
      this.penalise(CH.scoring.PENALTY.fakeCheese, c.x, c.y, 'THAT WAS NOT CHEESE.');
      CH.audio.play('fake_cheese');
      this.champ.distract();
      this.particles.burst(c.x, c.y, 'puff', 8, {});
      return;
    }

    c.collected = true;
    this.collectedCheese++;
    const mult = this.chain.hit();
    const pts = c.points * mult;
    this.award(pts, c.x, c.y, mult > 1 ? 'CHEESE CHAIN x' + mult + '!' : '');
    CH.audio.play('cheese_' + Math.min(5, this.chain.count - 1));
    this.particles.burst(c.x, c.y, 'star', 8, {});
    c.flash = 0.25;
    CH.render.flash('#FFD21E', 0.08);

    const fx = CH.Cheese.EFFECTS[c.type] || {};
    if (fx.refill) this.champ.fluster = Math.min(CH.Champ.MAX_FLUSTER,
                                                 this.champ.fluster + fx.refill);
    if (fx.gas) this.champ.giveGas(fx.gas, fx.charges);
    if (fx.jet) {
      this.champ.giveJet(fx.jet);
      this.message('JET FUEL x' + fx.jet + '!');
      CH.render.flash('#FF4A5A', 0.2);
    }
    if (fx.superSniffer) {
      this.champ.startSuperSniffer(fx.superSniffer);
      this.message('SUPER SNIFFER MODE!');
      CH.render.flash('#FFE066', 0.2);
    }
    if (c.hidden) {
      this.secretsFound++;
      this.award(CH.scoring.BONUS.secretFound, c.x, c.y, 'SECRET FOUND!');
    }
    if (fx.sing) {
      this.startPerformance(CH.singing.melodyFor(c.type), c);
    } else {
      this.champ.eat();
    }
    if (c.type === 'moon') {
      this.message('MOON CHEESE SECURED!');
      CH.audio.play('moon_fanfare');
    }
    this.checkProgressRewards(c);
  };

  World.prototype.squirrelSteals = function (sq, c) {
    if (c.carriedBy || c.collected) return;
    c.carriedBy = sq;
    sq.carrying = c;
    this.message('CHEESE STOLEN!');
    CH.audio.play('steal_warning');
    this.dangerT = 1.2;
  };

  World.prototype.cheeseEscaped = function (c, sq) {
    if (!c || c.gone) return;
    c.gone = true;
    c.carriedBy = null;
    if (sq) sq.carrying = null;
    this.penalise(CH.scoring.PENALTY.cheeseEscaped, sq ? sq.x : c.x,
                  sq ? sq.y : c.y, 'CHEESE ESCAPED!');
    CH.audio.play('steal_warning');
  };

  World.prototype.cheeseDestroyed = function (c) {
    if (c.gone || c.collected) return;
    c.gone = true;
    this.penalise(CH.scoring.PENALTY.cheeseDestroyed, c.x, c.y, 'CHEESE LOST!');
    this.particles.burst(c.x, c.y, 'puff', 10, {});
    CH.audio.play('fake_cheese', { volume: 0.6 });
  };

  World.prototype.defeatSquirrel = function (s, combo) {
    if (s.dead) return;
    const recovered = s.carrying;
    const goldBonus = s.type === 'goldtail' ? s.stolenCount * 400 : 0;
    s.defeat();
    this.award(s.score + goldBonus, s.x + s.w / 2, s.y, 'SQUIRREL DEFEATED!');
    if (recovered) {
      this.award(CH.scoring.BONUS.cheeseSaved, s.x + s.w / 2, s.y - 40, 'CHEESE SAVED!');
    }
    const bonus = CH.scoring.comboBonus(combo);
    if (bonus > 0) {
      this.award(bonus, s.x + s.w / 2, s.y - 80, CH.scoring.comboLabel(combo));
    }
    this.particles.burst(s.x + s.w / 2, s.y + s.h / 2, 'star', 10, {});
    this.particles.burst(s.x + s.w / 2, s.y + s.h / 2, 'note', 6, {});
    this.particles.burst(s.x + s.w / 2, s.y + s.h / 2, 'puff', 6, {});
    CH.audio.play('squirrel_defeat');
    CH.render.shake(10, 0.18);
  };

  World.prototype.dangerPing = function () { this.dangerT = 0.4; };

  // --- interactions ---------------------------------------------------------

  World.prototype.spawnGas = function (x, y, kind, boosted) {
    this.gas.push(new CH.Gas(this, x, y, kind, boosted));
  };

  World.prototype.spawnJet = function (x, y, angle, boosted) {
    this.gas.push(new CH.Jet(this, x, y, angle, boosted));
  };

  World.prototype.spawnAcorn = function (x, y, vx, vy, big) {
    this.acorns.push(new CH.props.Acorn(this, x, y, vx, vy, big));
  };

  World.prototype.spawnFake = function (x, y) {
    const col = CH.tiles.colAt(x);
    const row = CH.tiles.rowAt(y - 10);
    this.cheese.push(new CH.Cheese(this, { t: 'fake', col: col, row: row }));
  };

  /** A sniff reveals fakes and lying signs nearby, and breaks distractions. */
  World.prototype.onSniff = function (champ) {
    const R = 420;
    let found = 0;
    this.cheese.forEach(function (c) {
      if (c.fake && !c.collected &&
          U.dist(c.x, c.y, champ.centerX(), champ.centerY()) < R) {
        c.hidden = false;
        c.revealedFake = true;
        found++;
      }
    });
    this.signs.forEach(function (s) {
      if (s.lying && U.dist(s.x, s.y, champ.centerX(), champ.centerY()) < R) {
        s.revealed = true;
        found++;
      }
    });
    // also reveals hidden cheese right under his nose
    this.revealNearby(champ.centerX(), champ.centerY(), 260);
    if (found) this.message('FALSE CHEESE!');
    champ.distracted = 0;

    // scares off squirrels standing very close
    this.squirrels.forEach(function (s) {
      if (U.dist(s.centerX(), s.centerY(), champ.centerX(), champ.centerY()) < 200) {
        s.vx = U.sign(s.centerX() - champ.centerX()) * s.speed * 1.6;
        s.confuse(1.2);
      }
    });
  };

  World.prototype.revealNearby = function (x, y, radius) {
    let n = 0;
    this.cheese.forEach(function (c) {
      if (c.hidden && !c.collected && U.dist(c.x, c.y, x, y) < radius) {
        c.hidden = false; n++;
      }
    });
    if (n) this.message('CHEESE DETECTED!');
    return n;
  };

  World.prototype.markDistantCheese = function () {
    this.cheese.forEach(function (c) { if (c.hidden) c.hidden = false; });
    this.message('CHEESE DETECTED!');
  };

  World.prototype.scareSquirrels = function (x, radius) {
    this.squirrels.forEach(function (s) {
      if (Math.abs(s.centerX() - x) < radius && s.score <= 200) {
        s.confuse(2.5);
        s.vx = U.sign(s.centerX() - x) * s.speed * 1.5;
      }
    });
  };

  World.prototype.nearestCheeseX = function (x) {
    let best = x, bestD = 1e9;
    this.cheese.forEach(function (c) {
      if (c.collected || c.gone || c.fake) return;
      const d = Math.abs(c.x - x);
      if (d < bestD) { bestD = d; best = c.x; }
    });
    return best;
  };

  World.prototype.nearestSwitch = function (x, y) {
    let best = null, bestD = 1e9;
    this.switches.forEach(function (s) {
      const d = U.dist(s.x, s.y, x, y);
      if (d < bestD) { bestD = d; best = s; }
    });
    return best;
  };

  World.prototype.toggleSwitch = function (sw, by) {
    if (!sw || sw.cool > 0) return;
    // Vault locks latch: they are three bolts being drawn back, not a toggle.
    // Left as a toggle, standing on one flips it on and off every 0.6s and the
    // vault can never be opened at all.
    if (sw.target === 'vault' && sw.on) return;
    sw.cool = 0.6;
    sw.on = !sw.on;
    CH.audio.play('switch');
    this.particles.burst(sw.x, sw.y - 50, 'star', 6, {});

    if (sw.target === 'elevator') {
      this.elevators.forEach(function (e) { e.active = sw.on; });
      this.message(sw.on ? 'ELEVATOR ON' : 'ELEVATOR OFF');
    } else if (sw.target === 'conveyor') {
      this.flipConveyors();
      this.message('BELTS REVERSED!');
    } else if (sw.target === 'vault') {
      const all = this.switches.every(function (s) { return s.on; });
      if (all && !this.vaultOpen) this.openVault();
    }

    // a squirrel flipping a switch that helps Champ is its own punishment
    if (by && by instanceof CH.Squirrel) {
      this.award(CH.scoring.BONUS.trapBackfire, sw.x, sw.y - 90, 'OWN TRAP!');
    }
  };

  World.prototype.flipConveyors = function () {
    for (let r = 0; r < CH.tiles.ROWS; r++) {
      for (let c = 0; c < CH.tiles.COLS; c++) {
        const ch = CH.tiles.at(this.grid, c, r);
        if (ch === '<') CH.tiles.set(this.grid, c, r, '>');
        else if (ch === '>') CH.tiles.set(this.grid, c, r, '<');
      }
    }
  };

  World.prototype.scrambleSigns = function () {
    this.signs.forEach(function (s) { s.dir = -s.dir; s.lying = true; s.revealed = false; });
  };

  World.prototype.openVault = function () {
    this.vaultOpen = true;
    for (let r = 0; r < CH.tiles.ROWS; r++) {
      for (let c = 0; c < CH.tiles.COLS; c++) {
        if (CH.tiles.at(this.grid, c, r) === 'V') CH.tiles.set(this.grid, c, r, ' ');
      }
    }
    this.message('VAULT OPEN!');
    CH.audio.play('vault_open');
    CH.render.flash('#FFE066', 0.3);
    CH.render.shake(24, 0.6);
  };

  /** Digging on a diggable tile can uncover buried cheese. */
  World.prototype.finishDig = function (champ) {
    const col = CH.tiles.colAt(champ.centerX());
    const row = CH.tiles.rowAt(champ.y + champ.h + 8);
    const ch = CH.tiles.at(this.grid, col, row);
    if (CH.tiles.def(ch).dig) {
      CH.tiles.set(this.grid, col, row, ' ');
      this.particles.burst(champ.centerX(), champ.y + champ.h, 'puff', 10, {});
      this.revealNearby(champ.centerX(), champ.y + champ.h + 60, 200);
      this.award(100, champ.centerX(), champ.y, '');
    }
  };

  World.prototype.startPerformance = function (key, cheese) {
    this.performance = new CH.singing.Performance(this, key, cheese);
  };

  World.prototype.onPerformanceEnd = function () {
    this.performance = null;
    this.game.startGameplayAudio();
  };

  // --- update ---------------------------------------------------------------

  World.prototype.update = function (dt, input) {
    this.animT += dt;

    if (this.performance) {
      this.performance.update(dt, input);
      this.particles.update(dt);
      this.champ.anim.update(dt);
      return;
    }

    if (this.complete) {
      this.completeT += dt;
      this.champ.update(dt, CH.noInput);
      this.particles.update(dt);
      return;
    }

    // timer
    this.time -= dt;
    if (this.time <= 30 && this.time + dt > 30) this.message('HURRY UP!');
    if (this.time <= 0) {
      this.time = 0;
      this.game.loseLife('TIME UP!');
      return;
    }

    this.chain.update(dt);
    if (this.dangerT > 0) this.dangerT -= dt;

    this.champ.update(dt, input);
    if (this.champ.dead) { this.game.loseLife('OH NO!'); return; }

    this.cheese.forEach(function (c) { c.update(dt); });
    this.squirrels.forEach(function (s) { s.update(dt); });
    this.friends.forEach(function (f) { f.update(dt); });
    this.elevators.forEach(function (e) { e.update(dt); });
    this.switches.forEach(function (s) { s.update(dt); });
    this.chutes.forEach(function (c) { c.update(dt); });
    this.machines.forEach(function (m) { m.update(dt); });
    if (this.boss) this.boss.update(dt);

    for (let i = this.gas.length - 1; i >= 0; i--) {
      this.gas[i].update(dt);
      if (this.gas[i].dead) this.gas.splice(i, 1);
    }
    for (let i = this.acorns.length - 1; i >= 0; i--) {
      this.acorns[i].update(dt);
      if (this.acorns[i].dead) this.acorns.splice(i, 1);
    }
    for (let i = this.squirrels.length - 1; i >= 0; i--) {
      if (this.squirrels[i].dead) this.squirrels.splice(i, 1);
    }

    this.particles.update(dt);
    this.checkChampCollisions();
    this.checkComplete();

    // music speeds up as the clock runs down
    CH.audio.setMusicRate(this.time < 20 ? 1.22 : 1);
  };

  World.prototype.checkChampCollisions = function () {
    const champ = this.champ;
    if (champ.dead) return;
    const cr = champ.rect();

    // cheese
    for (let i = 0; i < this.cheese.length; i++) {
      const c = this.cheese[i];
      if (c.collected || c.gone || c.carriedBy) continue;
      if (c.vaulted && !this.vaultOpen) continue;
      if (c.hidden && champ.superSniffer <= 0) continue;
      if (U.aabb(cr, c.rect())) this.collect(c);
    }

    // switches -- Champ can flip them by touch
    for (let i = 0; i < this.switches.length; i++) {
      const s = this.switches[i];
      if (s.cool <= 0 && U.aabb(cr, s.rect())) this.toggleSwitch(s, champ);
    }

    // hazards
    const t = CH.tiles;
    if (t.rectFlag(this.grid, champ.x + 12, champ.y + 12, champ.w - 24, champ.h - 12,
                   t.isHazard)) {
      if (champ.hurt(1)) return;
      champ.vy = -700;
    }
    if (t.rectFlag(this.grid, champ.x + 20, champ.y + champ.h - 20, champ.w - 40, 18,
                   t.isWater)) {
      // water is only safe on a turtle's back
      let onTurtle = false;
      this.friends.forEach(function (f) {
        const p = f.platformRect && f.platformRect();
        if (p && U.aabb(champ.rect(), { x: p.x, y: p.y - 10, w: p.w, h: 30 })) onTurtle = true;
      });
      if (!onTurtle) {
        CH.audio.play('splash');
        champ.die();
        return;
      }
    }
    if (CH.physics.fellOut(champ)) champ.die();
  };

  World.prototype.checkComplete = function () {
    if (this.complete) return;
    let remaining = 0;
    for (let i = 0; i < this.cheese.length; i++) {
      const c = this.cheese[i];
      if (c.fake) continue;
      if (!c.collected && !c.gone) remaining++;
    }
    if (this.def.boss && !this.vaultOpen) return;
    if (remaining === 0) {
      this.complete = true;
      this.completeT = 0;
      this.champ.celebrate(2.5);
      CH.audio.stopMusic();
      CH.audio.play('stage_clear');
      this.award(CH.scoring.BONUS.stageClear, undefined, undefined, 'STAGE CLEAR!');
      if (this.collectedCheese >= this.totalCheese) {
        this.award(CH.scoring.BONUS.allCheese, undefined, undefined, 'ALL CHEESE!');
      }
      this.award(Math.floor(this.time) * CH.scoring.BONUS.timeBonusPerSecond);
    }
  };

  World.prototype.cheeseRemaining = function () {
    let n = 0;
    for (let i = 0; i < this.cheese.length; i++) {
      const c = this.cheese[i];
      if (!c.fake && !c.collected && !c.gone) n++;
    }
    return n;
  };

  /** After losing a life: reset hazards and enemies, keep collected cheese. */
  World.prototype.respawn = function () {
    this.champ = new CH.Champ(this, this.def.start.col, this.def.start.row);
    this.gas.length = 0;
    this.acorns.length = 0;
    this.squirrels.length = 0;
    const self = this;
    (this.def.squirrels || []).forEach(function (s) { self.spawnSquirrel(s); });
    this.cheese.forEach(function (c) {
      if (c.carriedBy) { c.carriedBy = null; c.loose = false; c.x = c.homeX; c.y = c.homeY; }
    });
    this.time = Math.max(this.time, 30);
    this.chain = new CH.Cheese.Chain();
    this.performance = null;
    this.message('READY');
  };

  // --- draw -----------------------------------------------------------------

  World.prototype.draw = function () {
    const R = CH.render;
    const bg = CH.assets.background(this.def.backdrop);
    if (bg) {
      R.ctx.drawImage(bg, 0, 0, R.W, R.H);
    } else {
      R.clear('#0b0714');
    }

    CH.tiles.draw(this.grid, this.animT);

    this.chutes.forEach(function (c) { c.draw(); });
    this.machines.forEach(function (m) { m.draw(); });
    this.signs.forEach(function (s) { s.draw(); });
    this.switches.forEach(function (s) { s.draw(); });
    this.elevators.forEach(function (e) { e.draw(); });
    this.friends.forEach(function (f) { f.draw(); });

    const champ = this.champ;
    this.cheese.forEach(function (c) { c.draw(champ); });
    this.acorns.forEach(function (a) { a.draw(); });
    if (this.boss) this.boss.draw();
    this.squirrels.forEach(function (s) { s.draw(); });
    this.champ.draw();
    this.gas.forEach(function (g) { g.draw(); });
    this.particles.draw();

    if (CH.debug && CH.debug.showBoxes) this.drawBoxes();
  };

  World.prototype.drawBoxes = function () {
    const ctx = CH.render.ctx;
    ctx.save();
    ctx.lineWidth = 3;
    function box(r, col) {
      ctx.strokeStyle = col;
      ctx.strokeRect(r.x, r.y, r.w, r.h);
    }
    box(this.champ.rect(), '#46D83C');
    this.squirrels.forEach(function (s) { box(s.rect(), '#F03028'); });
    this.cheese.forEach(function (c) { if (!c.collected) box(c.rect(), '#FFD21E'); });
    this.acorns.forEach(function (a) { box(a.rect(), '#FF7A18'); });
    if (this.boss) box(this.boss.rect(), '#B478FF');
    ctx.restore();
  };

  return World;
})();

/* A stand-in input object for cutscenes, so entity code can call the same API. */
CH.noInput = {
  axis: function () { return 0; },
  axisY: function () { return 0; },
  held: function () { return false; },
  pressed: function () { return false; },
  released: function () { return false; }
};
