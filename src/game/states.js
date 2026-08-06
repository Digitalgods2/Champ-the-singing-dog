/* states.js -- the cabinet front end and the top-level game state machine.
 *
 * States: boot -> coin -> title -> controls -> ready -> play -> (pause,
 * stageclear, dead) -> gameover -> hiscore -> attract -> coin.
 *
 * Attract mode runs the real game with a simple bot driving Champ, so the demo
 * on screen is genuinely the game rather than a canned animation.
 */
window.CH = window.CH || {};

CH.Game = (function () {
  'use strict';

  const U = CH.util;

  function Game() {
    this.state = 'coin';
    this.t = 0;
    this.world = null;
    this.score = new CH.scoring.Score();
    this.stageIndex = 0;
    this.loop = 0;
    this.credits = 0;
    this.attract = false;
    this.bot = null;
    this.initials = ['A', 'A', 'A'];
    this.initialIndex = 0;
    this.hiscoreRank = -1;
    this.readyT = 0;
    this.deadT = 0;
    this.clearT = 0;
    this.attractTimer = 12;
    this.paused = false;
    this.returnTo = 'coin';   // where HELP / SCORES go back to
  }

  Game.prototype.setState = function (s) { this.state = s; this.t = 0; };

  // --- flow -----------------------------------------------------------------

  Game.prototype.insertCoin = function () {
    this.credits++;
    CH.audio.play('coin');
    if (this.state === 'coin' || this.state === 'attract') this.setState('title');
  };

  Game.prototype.startGame = function () {
    if (this.credits <= 0) return;
    CH.audio.stopMusic();
    this.credits--;
    this.score = new CH.scoring.Score();
    this.stageIndex = 0;
    this.loop = 0;
    this.attract = false;
    CH.singing.resetSeen();
    this.startStage(0, 0);
  };

  Game.prototype.startStage = function (index, loop) {
    this.stageIndex = index;
    this.loop = loop === undefined ? this.loop : loop;
    this.score.multiplier = 1 + this.loop;
    this.world = new CH.World(this, index, this.loop);
    CH.world = this.world;
    this.readyT = 1.6;
    this.setState('ready');
    this.startGameplayAudio();
  };

  Game.prototype.nextStage = function () {
    let next = this.stageIndex + 1;
    let loop = this.loop;
    if (next >= CH.levels.count()) { next = 0; loop++; }
    this.startStage(next, loop);
  };

  Game.prototype.loseLife = function (msg) {
    if (this.state === 'dead') return;
    this.setState('dead');
    this.deadT = 2.0;
    if (msg && this.world) this.world.message(msg);
    CH.audio.stopMusic();
    this.score.loseLife();
  };

  Game.prototype.startAttract = function () {
    this.attract = true;
    this.score = new CH.scoring.Score();
    this.loop = 0;
    this.world = new CH.World(this, Math.floor(Math.random() * 3), 0);
    CH.world = this.world;
    this.bot = new CH.Bot(this.world);
    this.setState('attract');
    this.startDemoAudio();
  };

  /**
   * Start the demo's music. Browsers will not create an AudioContext until the
   * player has interacted, and the attract loop kicks in on a timer long before
   * that -- so this has to be safe to call repeatedly and simply do nothing
   * until audio is actually available.
   */
  Game.prototype.startDemoAudio = function () {
    if (!CH.audio.isReady()) return false;
    CH.audio.resume();                   // may be suspended by autoplay policy
    if (CH.audio.trackPlaying() === 'demo') return true;
    if (CH.audio.playTrack('demo', { loop: true, volume: 0.8 })) return true;
    CH.audio.playMusic('stage', 1);      // fall back to the sequenced theme
    return false;
  };

  /**
   * Keep the supplied gameplay song running through every stage. Calls are
   * idempotent, so entering play after READY does not restart a track that is
   * already running. The generated stage themes remain a safe fallback.
   */
  Game.prototype.startGameplayAudio = function () {
    if (!CH.audio.isReady()) return false;
    CH.audio.resume();
    if (CH.audio.trackPlaying() === 'gameplay') return true;
    if (CH.audio.playTrack('gameplay', { loop: true, volume: 0.8 })) return true;
    if (this.world) CH.audio.playMusic(this.world.def.music, 1);
    return false;
  };

  // --- update ---------------------------------------------------------------

  Game.prototype.update = function (dt) {
    const input = CH.input;
    this.t += dt;

    if (input.pressed('mute')) {
      const m = CH.audio.toggleMute();
      CH.audioUI.flash();
      if (this.world) this.world.message(m ? 'SOUND OFF' : 'SOUND ON');
    }
    if (input.pressed('volUp')) {
      CH.audio.setVolume(CH.audio.getVolume() + 0.1);
      CH.audioUI.flash();
    }
    if (input.pressed('volDown')) {
      CH.audio.setVolume(CH.audio.getVolume() - 0.1);
      CH.audioUI.flash();
    }
    CH.audioUI.update(input);
    if (input.pressed('coin')) this.insertCoin();

    // HELP is reachable from every screen, including mid-game.
    if (input.pressed('help') && this.state !== 'help') {
      this.returnTo = this.state;
      CH.audio.play('menu_blip');
      this.setState('help');
      return;
    }
    // The high-score table is reachable from the front end.
    if (input.pressed('scores') && (this.state === 'coin' || this.state === 'title')) {
      this.returnTo = this.state;
      CH.audio.play('menu_blip');
      this.setState('scores');
      return;
    }
    // ESC quits the current game back to the front end.
    if (input.pressed('quit')) {
      if (this.state === 'play' || this.state === 'pause' || this.state === 'ready') {
        CH.audio.stopMusic();
        CH.audio.play('pause');
        this.setState('gameover');
        this.t = 2.4;
        return;
      }
      if (this.state === 'help' || this.state === 'scores' || this.state === 'controls') {
        this.setState(this.returnTo === 'help' ? 'coin' : this.returnTo);
        return;
      }
    }

    // debug is only reachable while actually playing
    if ((this.state === 'play' || this.state === 'pause') && input.pressed('debug')) {
      CH.debug.toggle();
    }
    if (CH.debug.open) {
      CH.debug.update(this, input);
      CH.debug.apply(this.world);
      return;
    }

    switch (this.state) {
      case 'coin':      this.updateCoin(dt, input); break;
      case 'title':     this.updateTitle(dt, input); break;
      case 'controls':
      case 'help':      this.updateHelp(dt, input); break;
      case 'scores':    this.updateScores(dt, input); break;
      case 'ready':     this.updateReady(dt, input); break;
      case 'play':      this.updatePlay(dt, input); break;
      case 'pause':     this.updatePause(dt, input); break;
      case 'dead':      this.updateDead(dt, input); break;
      case 'clear':     this.updateClear(dt, input); break;
      case 'gameover':  this.updateGameOver(dt, input); break;
      case 'hiscore':   this.updateHiScore(dt, input); break;
      case 'attract':   this.updateAttract(dt, input); break;
    }
  };

  Game.prototype.updateCoin = function (dt, input) {
    this.attractTimer -= dt;
    if (this.attractTimer <= 0) { this.attractTimer = 30; this.startAttract(); }
    if (input.pressed('start')) this.insertCoin();
  };

  Game.prototype.updateTitle = function (dt, input) {
    this.attractTimer -= dt;
    if (input.pressed('act')) { this.setState('controls'); return; }
    if (input.pressed('start') || input.pressed('jump')) {
      if (this.credits > 0) this.startGame();
      else this.insertCoin();
    }
    if (this.attractTimer <= 0 && this.credits === 0) {
      this.attractTimer = 30;
      this.startAttract();
    }
  };

  Game.prototype.updateHelp = function (dt, input) {
    if (input.pressed('start') || input.pressed('act') || input.pressed('jump')) {
      const back = this.returnTo;
      // returning into a live game resumes it; otherwise go to the front end
      if ((back === 'play' || back === 'pause' || back === 'ready') && this.world) {
        this.setState('pause');
      } else {
        this.setState(this.credits > 0 ? 'title' : 'coin');
      }
      CH.audio.play('menu_blip');
    }
  };

  Game.prototype.updateScores = function (dt, input) {
    if (input.pressed('start') || input.pressed('act') || input.pressed('jump')) {
      this.world = null;
      CH.world = null;
      this.setState(this.credits > 0 ? 'title' : 'coin');
      this.attractTimer = 20;
      CH.audio.play('menu_blip');
    }
  };

  Game.prototype.updateReady = function (dt, input) {
    this.readyT -= dt;
    this.world.champ.anim.update(dt);
    if (this.readyT <= 0) {
      this.setState('play');
      this.startGameplayAudio();
    }
  };

  Game.prototype.updatePlay = function (dt, input) {
    if (input.pressed('start')) {
      this.setState('pause');
      CH.audio.play('pause');
      CH.audio.stopMusic();
      return;
    }
    CH.debug.apply(this.world);
    this.world.update(dt, input);
    if (this.world.complete && this.world.completeT > 2.6) {
      this.setState('clear');
      this.clearT = 2.4;
    }
  };

  Game.prototype.updatePause = function (dt, input) {
    if (input.pressed('start')) {
      this.setState('play');
      this.startGameplayAudio();
    }
    if (input.pressed('restart')) {
      this.setState('gameover');
      this.t = 2;
    }
  };

  Game.prototype.updateDead = function (dt, input) {
    this.deadT -= dt;
    this.world.champ.update(dt, CH.noInput);
    this.world.particles.update(dt);
    if (this.deadT <= 0) {
      if (this.score.gameOver()) {
        CH.audio.play('game_over');
        this.setState('gameover');
      } else {
        this.world.respawn();
        this.readyT = 1.4;
        this.setState('ready');
      }
    }
  };

  Game.prototype.updateClear = function (dt, input) {
    this.clearT -= dt;
    if (this.clearT <= 0) this.nextStage();
  };

  Game.prototype.updateGameOver = function (dt, input) {
    if (this.t > 2.5 || input.pressed('start') || input.pressed('restart')) {
      this.hiscoreRank = CH.storage.rankOf(this.score.value);
      if (this.hiscoreRank >= 0) {
        // Start from whatever they entered last time -- most players use the
        // same initials every run, and retyping them each game is a chore.
        const last = (CH.storage.lastInitials() || 'AAA').padEnd(3, 'A');
        this.initials = [last[0], last[1], last[2]];
        this.initialIndex = 0;
        CH.audio.play('highscore');
        this.setState('hiscore');
      } else {
        // Even without a ranking place, always show the table so the player
        // can see what they were chasing.
        this.setState('scores');
      }
    }
  };

  Game.prototype.updateHiScore = function (dt, input) {
    const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 ';

    // Typing wins over everything else: it is what people reach for first.
    const chars = input.typed();
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      if (ch === '') {
        this.initialIndex = Math.max(0, this.initialIndex - 1);
        this.initials[this.initialIndex] = 'A';
        CH.audio.play('menu_blip');
      } else if (LETTERS.indexOf(ch) >= 0) {
        this.initials[this.initialIndex] = ch;
        // Stop on the last slot rather than committing, so a typo is fixable.
        this.initialIndex = Math.min(2, this.initialIndex + 1);
        CH.audio.play('menu_blip');
      }
    }

    // W, A, S and D are movement aliases *and* letters. If the player typed
    // this frame, the keystroke was meant as text -- running the cursor logic
    // as well would type 'S' and then immediately wind it back to 'R'.
    if (chars.length) return;

    // UP must go A -> B -> C. It previously stepped backwards, so the first
    // press off 'A' wrapped straight round to a blank and the whole control
    // felt broken.
    const cur = this.initials[this.initialIndex] || 'A';
    let idx = LETTERS.indexOf(cur);
    if (idx < 0) idx = 0;
    if (input.pressed('up')) {
      this.initials[this.initialIndex] = LETTERS[(idx + 1) % LETTERS.length];
      CH.audio.play('menu_blip');
    }
    if (input.pressed('down')) {
      this.initials[this.initialIndex] =
        LETTERS[(idx + LETTERS.length - 1) % LETTERS.length];
      CH.audio.play('menu_blip');
    }
    if (input.pressed('right')) {
      this.initialIndex = Math.min(2, this.initialIndex + 1);
      CH.audio.play('menu_blip');
    }
    if (input.pressed('left')) {
      this.initialIndex = Math.max(0, this.initialIndex - 1);
      CH.audio.play('menu_blip');
    }

    // ENTER (or the action button) files the score.
    if (input.pressed('start') || input.pressed('act') || input.pressed('jump')) {
      const name = this.initials.join('').trim() || 'AAA';
      CH.storage.insert(name, this.score.value);
      this.justRanked = name;
      this.setState('scores');
    }
  };

  Game.prototype.updateAttract = function (dt, input) {
    this.attractTimer -= dt;
    if (input.anyPressed() || input.pressed('start')) {
      CH.audio.stopTrack();
      this.world = null;
      CH.world = null;
      this.attract = false;
      this.setState(this.credits > 0 ? 'title' : 'coin');
      this.attractTimer = 20;
      return;
    }
    // Audio is usually unlocked *after* the demo has already started, so keep
    // attempting until it takes rather than failing once and staying silent.
    this.startDemoAudio();

    this.bot.update(dt);
    this.world.update(dt, this.bot.input);
    if (this.world.champ.dead || this.world.complete || this.attractTimer <= 0) {
      CH.audio.stopTrack();
      CH.audio.stopMusic();
      this.world = null;
      CH.world = null;
      this.attract = false;
      this.setState('coin');
      this.attractTimer = 20;
    }
  };

  // --- draw -----------------------------------------------------------------

  Game.prototype.draw = function (dt) {
    const R = CH.render;
    R.clear('#07050c');
    R.beginWorld(dt);

    if (this.world) this.world.draw();
    R.endWorld();

    // Full-screen menus own the whole display -- drawing the score strip
    // behind them just bleeds through the dim layer.
    const fullScreen = (this.state === 'help' || this.state === 'scores' ||
                        this.state === 'controls' || this.state === 'hiscore');
    if (!fullScreen) {
      if (this.world) CH.hud.draw(this, this.world);
      else CH.hud.draw(this, null);
    }

    switch (this.state) {
      case 'coin':     this.drawCoin(); break;
      case 'title':    this.drawTitle(); break;
      case 'controls':
      case 'help':     this.drawHelp(); break;
      case 'scores':   this.drawScores(); break;
      case 'ready':    this.drawReady(); break;
      case 'pause':    this.drawPause(); break;
      case 'dead':     this.drawDead(); break;
      case 'clear':    this.drawClear(); break;
      case 'gameover': this.drawGameOver(); break;
      case 'hiscore':  this.drawHiScore(); break;
      case 'attract':  this.drawAttract(); break;
    }
    if (this.world && this.world.performance) this.world.performance.draw();

    CH.debug.draw(this);
    R.post(dt);
    CH.audioUI.draw();
  };

  /** Browsers block audio until the page is interacted with; say so plainly
   *  rather than leaving the player wondering why it is silent. */
  function drawSoundPrompt(y) {
    if (CH.audio.isReady() && CH.audio.contextState() === 'running') return;
    const R = CH.render;
    const a = 0.55 + 0.45 * Math.abs(Math.sin(performance.now() / 500));
    R.ctx.save();
    R.ctx.globalAlpha = a;
    R.text('CLICK ANYWHERE TO ENABLE SOUND', R.W / 2, y, {
      size: 28, align: 'center', color: '#5CE8FF', glow: '#5CE8FF', track: 3
    });
    R.ctx.restore();
  }

  function dim(alpha) {
    const R = CH.render;
    R.ctx.save();
    R.ctx.globalAlpha = alpha;
    R.ctx.fillStyle = '#05030a';
    R.ctx.fillRect(0, 0, R.W, R.H);
    R.ctx.restore();
  }

  /** The cabinet marquee: big stacked title with a glow. */
  function drawLogo(cy) {
    const R = CH.render;
    R.text('CHAMP', R.W / 2, cy, {
      size: 190, align: 'center', color: '#FFD21E', glow: '#FF7A18',
      glowSize: 60, track: 12, outlineWidth: 22
    });
    R.text('THE SINGING DOG', R.W / 2, cy + 120, {
      size: 62, align: 'center', color: '#5CE8FF', glow: '#5CE8FF',
      glowSize: 30, track: 10, outlineWidth: 10
    });
  }

  /* Vertical budget for the 1080px screen, top to bottom:
   *   250 title   366 subtitle   640 Champ   720 INSERT COIN   782 prompt
   *   846 table header   888..964 three rows   1032 footer
   * Everything below is measured against that; adding a line means taking
   * space from somewhere else rather than letting two things share a row. */
  Game.prototype.drawCoin = function () {
    const R = CH.render;
    dim(0.82);
    drawLogo(250);
    const key = CH.assets.anims('champ').idle.frames[Math.floor(this.t * 4) % 6];
    R.sprite(key, R.W / 2, 640, { scale: 1.3, ax: 0.5, ay: 1 });

    if (Math.floor(this.t * 2) % 2 === 0) {
      R.text('INSERT COIN', R.W / 2, 720, {
        size: 58, align: 'center', color: '#FFFFFF', glow: '#FFD21E', track: 8
      });
    }
    R.text('PRESS  C  OR  ENTER  TO INSERT COIN', R.W / 2, 782, {
      size: 25, align: 'center', color: 'rgba(255,255,255,0.6)', track: 3
    });
    drawHiScoreTable(846, 3, 38);
    R.text('H  HELP & CONTROLS      T  HIGH SCORES', R.W / 2, 1032, {
      size: 24, align: 'center', color: 'rgba(255,255,255,0.45)', track: 2
    });
    drawSoundPrompt(996);
  };

  Game.prototype.drawTitle = function () {
    const R = CH.render;
    dim(0.82);
    drawLogo(250);
    const key = CH.assets.anims('champ').celebrate.frames[Math.floor(this.t * 8) % 4];
    R.sprite(key, R.W / 2, 660, { scale: 1.4, ax: 0.5, ay: 1 });
    if (Math.floor(this.t * 2.5) % 2 === 0) {
      R.text('PRESS START', R.W / 2, 754, {
        size: 60, align: 'center', color: '#46D83C', glow: '#46D83C', track: 8
      });
    }
    R.text('CREDITS  ' + this.credits, R.W / 2, 830, {
      size: 30, align: 'center', color: '#FFFFFF', track: 3
    });
    R.text('H  HELP & CONTROLS      T  HIGH SCORES', R.W / 2, 1032, {
      size: 24, align: 'center', color: 'rgba(255,255,255,0.5)', track: 2
    });
  };

  Game.prototype.drawHelp = function () {
    const R = CH.render;
    dim(0.94);
    R.text('HELP  &  CONTROLS', R.W / 2, 62, {
      size: 56, align: 'center', color: '#FFD21E', glow: '#FF7A18', track: 8
    });

    const LEFT = [
      ['ARROWS / WASD', 'Move, climb ladders'],
      ['SPACE', 'Jump  (forgiving timing)'],
      ['DOWN + SPACE', 'Drop through a platform'],
      ['Z', 'Gas cloud  -  fires BEHIND you'],
      ['J', 'AUTO-AIM gas  -  turns to face the enemy'],
      ['V  or  L', 'JET BLAST  -  needs red cheddar'],
      ['X  or  K', 'Sniff / bark, tap song beats'],
      ['DOWN + X', 'Dig for buried cheese']
    ];
    const RIGHT = [
      ['ENTER', 'Start  /  Pause'],
      ['C  or  5', 'Insert coin'],
      ['ESC', 'Quit game, back to title'],
      ['R', 'End game (while paused)'],
      ['H  or  F1', 'This help screen'],
      ['T', 'High score table'],
      ['M', 'Mute        [  ]   Volume'],
      ['`', 'Debug menu (during play only)']
    ];

    function column(rows, kx, vx, y0) {
      rows.forEach(function (r, i) {
        const y = y0 + i * 48;
        R.text(r[0], kx, y, { size: 27, align: 'right', color: '#5CE8FF', track: 1 });
        R.text(r[1], vx, y, { size: 26, color: '#FFFFFF' });
      });
    }
    column(LEFT, 380, 410, 160);
    column(RIGHT, 1330, 1360, 160);

    // --- how to quit, called out on its own -------------------------------
    R.roundRect(400, 540, 1120, 124, 16, 'rgba(240,48,40,0.12)', '#F03028', 3);
    R.text('HOW TO QUIT', 700, 574, {
      size: 26, align: 'center', color: '#F03028', glow: '#F03028', track: 4
    });
    R.text('ESC ends the current game and returns to the title screen.', 440, 612, {
      size: 24, color: 'rgba(255,255,255,0.85)'
    });
    R.text(window.CHAMP_NATIVE
             ? window.CHAMP_NATIVE.quitKeys +
               ' exits to the desktop.      F11 toggles fullscreen.'
             : 'Close the browser tab to exit the game completely.',
           440, 644, { size: 24, color: 'rgba(255,255,255,0.6)' });

    // --- jet blast callout -------------------------------------------------
    R.roundRect(400, 680, 1120, 128, 16, 'rgba(255,74,90,0.12)', '#FF4A5A', 3);
    R.text('RED CHEDDAR  =  3 JET BLASTS', 440, 714, {
      size: 26, color: '#FF9C3A', glow: '#FF4A5A', track: 2
    });
    R.text('Pierces every squirrel in its path and kicks Champ the other way.', 440, 752, {
      size: 22, color: 'rgba(255,255,255,0.75)'
    });
    R.text('Hold DOWN + V to fire straight down and ROCKET JUMP to high cheese.',
           440, 784, { size: 22, color: '#FF9C3A' });

    // --- illustrated cast --------------------------------------------------
    const cast = [
      [CH.assets.anims('champ').idle.frames[0], 'CHAMP'],
      ['sq_sneaky_idle_0', 'SNEAKY'],
      ['sq_tosser_throw_0', 'TOSSER'],
      ['sq_decoy_taunt_0', 'DECOY'],
      ['sq_tunnel_run_0', 'TUNNEL'],
      ['sq_glider_glide_0', 'GLIDER'],
      ['sq_foreman_idle_0', 'FOREMAN'],
      ['sq_goldtail_carry_0', 'GOLD-TAIL'],
      ['turtle_walk_0', 'TURTLE'],
      ['llama_idle_0', 'LLAMA']
    ];
    cast.forEach(function (c, i) {
      const x = 150 + i * 180;
      R.sprite(c[0], x, 940, { scale: 0.62, ax: 0.5, ay: 1 });
      R.text(c[1], x, 966, {
        size: 20, align: 'center', color: 'rgba(255,255,255,0.75)', track: 1
      });
    });

    R.text('GAMEPAD SUPPORTED  -  A JUMP,  X GAS,  RB JET,  B/Y SNIFF,  START PAUSE',
           R.W / 2, 1010, {
      size: 22, align: 'center', color: 'rgba(255,255,255,0.5)', track: 2
    });
    R.text('PRESS ENTER, X OR SPACE TO RETURN', R.W / 2, 1050, {
      size: 26, align: 'center', color: '#FFD21E', track: 3
    });
  };

  /** The full high-score table as its own screen. */
  Game.prototype.drawScores = function () {
    const R = CH.render;
    dim(0.93);
    R.text('HIGH SCORES', R.W / 2, 110, {
      size: 72, align: 'center', color: '#FF9CBC', glow: '#FF9CBC', track: 10
    });

    const rows = CH.storage.scores();
    rows.forEach(function (r, i) {
      const y = 220 + i * 78;
      const fresh = this.justRanked && r[0] === this.justRanked &&
                    r[1] === this.score.value;
      const col = fresh ? '#FFD21E' : '#FFFFFF';
      if (fresh && Math.floor(this.t * 4) % 2 === 0) {
        R.roundRect(R.W / 2 - 470, y - 32, 940, 64, 12,
                    'rgba(255,210,30,0.12)', '#FFD21E', 3);
      }
      R.text(String(i + 1).padStart(2, ' ') + '.', R.W / 2 - 420, y, {
        size: 40, color: 'rgba(255,255,255,0.5)'
      });
      R.text(r[0], R.W / 2 - 250, y, { size: 44, color: col, track: 10 });
      R.text(CH.util.fmt(r[1], 7), R.W / 2 + 420, y, {
        size: 44, align: 'right', color: col, glow: fresh ? '#FFD21E' : null
      });
    }, this);

    if (this.score.value > 0) {
      R.text('YOUR SCORE   ' + CH.util.fmt(this.score.value, 7), R.W / 2, 900, {
        size: 38, align: 'center', color: '#5CE8FF', glow: '#5CE8FF', track: 3
      });
    }
    R.text(CH.storage.persistent
             ? 'SCORES ARE SAVED ON THIS COMPUTER'
             : 'STORAGE UNAVAILABLE  -  SCORES LAST THIS SESSION ONLY',
           R.W / 2, 956, {
      size: 22, align: 'center', color: 'rgba(255,255,255,0.45)', track: 2
    });
    R.text('PRESS ENTER, X OR SPACE TO CONTINUE', R.W / 2, 1020, {
      size: 28, align: 'center', color: '#FFD21E', track: 3
    });
  };

  Game.prototype.drawReady = function () {
    const R = CH.render;
    if (!this.world) return;      // nothing to announce without a loaded stage
    dim(0.35);
    R.text(this.world.def.name, R.W / 2, R.H / 2 - 80, {
      size: 72, align: 'center', color: '#FFD21E', glow: '#FF7A18', track: 6
    });
    R.text('READY', R.W / 2, R.H / 2 + 40, {
      size: 96, align: 'center', color: '#FFFFFF', glow: '#5CE8FF', track: 10
    });
  };

  Game.prototype.drawPause = function () {
    const R = CH.render;
    dim(0.7);
    R.text('PAUSED', R.W / 2, R.H / 2 - 30, {
      size: 96, align: 'center', color: '#5CE8FF', glow: '#5CE8FF', track: 10
    });
    R.text('ENTER RESUME    H HELP    ESC QUIT TO TITLE', R.W / 2, R.H / 2 + 70, {
      size: 30, align: 'center', color: 'rgba(255,255,255,0.7)', track: 3
    });
  };

  Game.prototype.drawDead = function () {
    const R = CH.render;
    R.text('OH NO!', R.W / 2, R.H / 2, {
      size: 92, align: 'center', color: '#F03028', glow: '#F03028', track: 8
    });
  };

  Game.prototype.drawClear = function () {
    const R = CH.render;
    dim(0.55);
    R.text('STAGE CLEAR!', R.W / 2, R.H / 2 - 40, {
      size: 92, align: 'center', color: '#46D83C', glow: '#46D83C', track: 8
    });
    R.text('SCORE  ' + CH.util.fmt(this.score.value, 7), R.W / 2, R.H / 2 + 60, {
      size: 44, align: 'center', color: '#FFFFFF', track: 4
    });
  };

  Game.prototype.drawGameOver = function () {
    const R = CH.render;
    dim(0.8);
    R.text('GAME OVER', R.W / 2, R.H / 2 - 40, {
      size: 110, align: 'center', color: '#F03028', glow: '#F03028', track: 10
    });
    R.text('SCORE  ' + CH.util.fmt(this.score.value, 7), R.W / 2, R.H / 2 + 70, {
      size: 46, align: 'center', color: '#FFFFFF', track: 4
    });
  };

  Game.prototype.drawHiScore = function () {
    const R = CH.render;
    dim(0.88);
    R.text('NEW HIGH SCORE!', R.W / 2, 180, {
      size: 76, align: 'center', color: '#FFD21E', glow: '#FF7A18', track: 8
    });
    R.text('ENTER YOUR INITIALS', R.W / 2, 270, {
      size: 30, align: 'center', color: 'rgba(255,255,255,0.7)', track: 4
    });

    for (let i = 0; i < 3; i++) {
      const x = R.W / 2 - 140 + i * 140;
      const sel = i === this.initialIndex;
      R.text(this.initials[i], x, 420, {
        size: 120, align: 'center',
        color: sel ? '#FFD21E' : '#FFFFFF',
        glow: sel ? '#FFD21E' : null
      });
      if (sel && Math.floor(this.t * 3) % 2 === 0) {
        R.rect(x - 46, 500, 92, 8, '#FFD21E');
      }
    }
    R.text('TYPE YOUR INITIALS   -   OR USE THE ARROW KEYS', R.W / 2, 566, {
      size: 26, align: 'center', color: 'rgba(255,255,255,0.6)', track: 2
    });
    R.text('PRESS ENTER WHEN DONE', R.W / 2, 606, {
      size: 28, align: 'center', color: '#FFD21E', glow: '#FFD21E', track: 3
    });
    drawHiScoreTable(662, 8, 46);
  };

  Game.prototype.drawAttract = function () {
    const R = CH.render;
    const a = 0.5 + 0.5 * Math.sin(this.t * 3);
    R.ctx.save();
    R.ctx.globalAlpha = a;
    R.text('DEMO', R.W / 2, R.HUD_H + 60, {
      size: 44, align: 'center', color: '#5CE8FF', glow: '#5CE8FF', track: 8
    });
    R.ctx.restore();
    R.text('INSERT COIN', R.W / 2, R.H - 70, {
      size: 56, align: 'center', color: '#FFFFFF', glow: '#FFD21E', track: 8
    });
    drawSoundPrompt(R.H - 22);
  };

  function drawHiScoreTable(y, count, spacing) {
    const R = CH.render;
    const rows = CH.storage.scores().slice(0, count);
    R.text('HIGH SCORES', R.W / 2, y, {
      size: 32, align: 'center', color: '#FF9CBC', track: 6
    });
    rows.forEach(function (r, i) {
      const yy = y + 42 + i * (spacing || 40);
      R.text((i + 1) + '.', R.W / 2 - 200, yy, { size: 30, color: 'rgba(255,255,255,0.55)' });
      R.text(r[0], R.W / 2 - 110, yy, { size: 30, color: '#FFD21E', track: 6 });
      R.text(CH.util.fmt(r[1], 7), R.W / 2 + 200, yy, {
        size: 30, align: 'right', color: '#FFFFFF'
      });
    });
  }

  Game.Bot = CH.Bot;   // kept for callers that reach through Game
  return Game;
})();
