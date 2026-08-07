/* scoring.js -- score, penalties, combos and extra lives.
 *
 * Kept separate from the world so the rules are readable in one place:
 * everything that adds or removes points goes through here, and the score can
 * never drop below zero.
 */
window.CH = window.CH || {};

CH.scoring = (function () {
  'use strict';

  const EXTRA_LIFE_EVERY = 50000;

  // Penalties are all defined here so they are easy to audit and tune.
  const PENALTY = {
    cheeseEscaped: 250,      // a squirrel got away with it
    fakeCheese: 100,         // touched a decoy
    songInterrupted: 300,
    cheeseDestroyed: 400     // fell into a disposal chute
  };

  const BONUS = {
    stageClear: 2000,
    allCheese: 5000,
    timeBonusPerSecond: 25,
    secretFound: 750,
    trapBackfire: 600,
    cheeseSaved: 400,
    helpedAnimal: 250
  };

  function Score() {
    this.value = 0;
    this.lives = 3;
    this.nextExtra = EXTRA_LIFE_EVERY;
    this.stageStartValue = 0;
    this.multiplier = 1;      // loop multiplier
  }

  Score.prototype.add = function (points) {
    if (points <= 0) return 0;
    const gained = Math.round(points * this.multiplier);
    this.value += gained;
    while (this.value >= this.nextExtra) {
      this.nextExtra += EXTRA_LIFE_EVERY;
      this.gainLife();
      if (CH.world) CH.world.message('EXTRA LIFE!');
    }
    return gained;
  };

  /** Award a life from either score or a stage-progress milestone. */
  Score.prototype.gainLife = function () {
    this.lives++;
    CH.audio.play('extra_life');
    return this.lives;
  };

  /** Subtract points, never below zero. */
  Score.prototype.penalise = function (points) {
    const before = this.value;
    this.value = Math.max(0, this.value - Math.round(points));
    return before - this.value;
  };

  Score.prototype.loseLife = function () {
    this.lives = Math.max(0, this.lives - 1);
    return this.lives;
  };

  Score.prototype.gameOver = function () { return this.lives <= 0; };

  /** Escalating bonus for defeating several squirrels with one cloud. */
  function comboBonus(n) {
    if (n <= 1) return 0;
    return [0, 0, 300, 800, 1600, 3000][Math.min(n, 5)] || 3000 + (n - 5) * 1000;
  }

  function comboLabel(n) {
    return ['', '', 'DOUBLE PUFF BONUS!', 'TRIPLE PUFF!', 'QUAD PUFF!',
            'PUFF MASTER!'][Math.min(n, 5)] || 'PUFF LEGEND!';
  }

  return { Score, PENALTY, BONUS, comboBonus, comboLabel, EXTRA_LIFE_EVERY };
})();
