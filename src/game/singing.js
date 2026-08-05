/* singing.js -- Champ's musical performances.
 *
 * When Champ finds important cheese the action pauses briefly, he tilts his
 * head up and sings a short melody. The player taps the interaction button in
 * rhythm for bonus points. Performances are deliberately short to protect the
 * arcade pacing, and any melody already seen once can be skipped.
 */
window.CH = window.CH || {};

CH.singing = (function () {
  'use strict';

  const U = CH.util;

  // Melodies as indices into the eight baked sing_N samples.
  const MELODIES = {
    wheel:   [0, 2, 4, 2],
    singing: [4, 2, 0, 2, 4, 5],
    golden:  [0, 4, 7, 4, 0, 4, 7],
    // cheddar gets a lower, punchier line -- it is the fuel cheese, not a treat
    cheddar: [7, 5, 2, 0, 2, 5],
    moon:    [0, 2, 4, 5, 7, 5, 4, 7]
  };

  const NOTE_GAP = 0.42;
  const HIT_WINDOW = 0.19;

  const seen = {};        // melody key -> true, enables skipping

  function Performance(world, key, cheese) {
    this.world = world;
    this.key = MELODIES[key] ? key : 'wheel';
    this.notes = MELODIES[this.key];
    this.cheese = cheese;
    this.t = -0.55;                 // lead-in before the first note
    this.index = 0;
    this.hits = 0;
    this.misses = 0;
    this.done = false;
    this.judged = [];
    this.canSkip = !!seen[this.key];
    seen[this.key] = true;
    this.lastFeedback = '';
    this.feedbackT = 0;
    world.champ.singing = true;
    CH.audio.stopMusic();
  }

  Performance.prototype.noteTime = function (i) { return i * NOTE_GAP; };

  Performance.prototype.update = function (dt, input) {
    if (this.done) return;
    if (this.feedbackT > 0) this.feedbackT -= dt;

    if (this.canSkip && (input.pressed('start') || input.pressed('jump'))) {
      this.finish(true);
      return;
    }

    const before = this.t;
    this.t += dt;

    // fire each note's audio as its time arrives
    for (let i = this.index; i < this.notes.length; i++) {
      const nt = this.noteTime(i);
      if (before < nt && this.t >= nt) {
        CH.audio.play('sing_' + this.notes[i], { volume: 0.8 });
        this.world.particles.burst(
          this.world.champ.centerX() + 60, this.world.champ.y - 20,
          'note', 3, { speed: 160, lift: 200, gravity: 120 });
      }
    }

    // player input judged against the nearest unjudged note
    if (input.pressed('act')) {
      let best = -1, bestD = 1e9;
      for (let i = 0; i < this.notes.length; i++) {
        if (this.judged[i]) continue;
        const d = Math.abs(this.t - this.noteTime(i));
        if (d < bestD) { bestD = d; best = i; }
      }
      if (best >= 0 && bestD <= HIT_WINDOW) {
        this.judged[best] = 'hit';
        this.hits++;
        this.feedback(bestD < HIT_WINDOW * 0.45 ? 'PERFECT!' : 'GOOD!');
        this.world.particles.burst(
          this.world.champ.centerX(), this.world.champ.y - 60, 'star', 6, {});
      } else {
        this.misses++;
        this.feedback('OFF BEAT');
      }
    }

    // notes that sailed past unjudged count as missed
    for (let i = 0; i < this.notes.length; i++) {
      if (!this.judged[i] && this.t > this.noteTime(i) + HIT_WINDOW) {
        this.judged[i] = 'miss';
      }
    }

    if (this.t > this.noteTime(this.notes.length - 1) + 0.7) this.finish(false);
  };

  Performance.prototype.feedback = function (str) {
    this.lastFeedback = str;
    this.feedbackT = 0.5;
  };

  Performance.prototype.finish = function (skipped) {
    if (this.done) return;
    this.done = true;
    this.world.champ.singing = false;

    if (!skipped) {
      const perfect = this.hits === this.notes.length && this.misses === 0;
      const bonus = this.hits * 250 + (perfect ? 1500 : 0);
      if (bonus > 0) {
        this.world.award(bonus, this.world.champ.centerX(),
                         this.world.champ.y - 40,
                         perfect ? 'PERFECT SONG!' : 'SONG BONUS');
      }
      if (perfect) {
        this.world.champ.celebrate(1.2);
        // friendly animals join in, stunned squirrels dance off
        this.world.squirrels.forEach(function (s) {
          if (s.stunTimer > 0) { s.dropCheese(); s.confuse(3); }
        });
      }
    }
    this.world.onPerformanceEnd(this);
  };

  Performance.prototype.draw = function () {
    const R = CH.render;
    const ctx = R.ctx;
    const cx = R.W / 2;
    const y = R.H - 210;

    ctx.save();
    ctx.globalAlpha = 0.72;
    R.roundRect(cx - 470, y - 66, 940, 150, 26, '#0d0a1a', '#5CE8FF', 4);
    ctx.restore();

    R.text('CHAMP SINGS!', cx, y - 26,
           { size: 44, align: 'center', color: '#5CE8FF', glow: '#5CE8FF', track: 4 });

    // beat track
    const spacing = 90;
    const total = (this.notes.length - 1) * spacing;
    for (let i = 0; i < this.notes.length; i++) {
      const nx = cx - total / 2 + i * spacing;
      const state = this.judged[i];
      const col = state === 'hit' ? '#46D83C' : (state === 'miss' ? '#F03028' : '#FFD21E');
      const near = 1 - U.clamp(Math.abs(this.t - this.noteTime(i)) / 0.5, 0, 1);
      const r = 20 + near * 12;
      ctx.save();
      ctx.globalAlpha = 0.35 + near * 0.65;
      ctx.fillStyle = col;
      ctx.shadowColor = col;
      ctx.shadowBlur = 22;
      ctx.beginPath();
      ctx.arc(nx, y + 34, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // playhead
    const px = cx - total / 2 + (this.t / NOTE_GAP) * spacing;
    ctx.save();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 4;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.moveTo(px, y + 4);
    ctx.lineTo(px, y + 64);
    ctx.stroke();
    ctx.restore();

    if (this.feedbackT > 0) {
      R.text(this.lastFeedback, cx, y + 100,
             { size: 34, align: 'center', color: '#fff', glow: '#FFD21E' });
    }
    if (this.canSkip) {
      R.text('ENTER TO SKIP', cx, y + 104,
             { size: 22, align: 'center', color: 'rgba(255,255,255,0.55)' });
    }
    R.text('TAP  X  ON THE BEAT', cx, y - 92,
           { size: 24, align: 'center', color: 'rgba(255,255,255,0.7)', track: 3 });
  };

  function melodyFor(cheeseType) {
    return MELODIES[cheeseType] ? cheeseType : 'wheel';
  }

  function resetSeen() { Object.keys(seen).forEach(function (k) { delete seen[k]; }); }

  return { Performance, MELODIES, melodyFor, resetSeen };
})();
