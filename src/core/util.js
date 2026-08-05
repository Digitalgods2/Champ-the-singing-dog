/* util.js -- small helpers shared by every system.
 *
 * The game uses a single global namespace (window.CH) with classic <script>
 * tags rather than ES modules, because Chrome refuses to import modules over
 * file:// and the game has to run by double-clicking index.html.
 */
window.CH = window.CH || {};

CH.util = (function () {
  'use strict';

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function sign(v) { return v < 0 ? -1 : (v > 0 ? 1 : 0); }

  /** Move `v` toward `target` by at most `step` -- friction and acceleration. */
  function approach(v, target, step) {
    if (v < target) return Math.min(v + step, target);
    if (v > target) return Math.max(v - step, target);
    return v;
  }

  function aabb(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x &&
           a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function dist(ax, ay, bx, by) { return Math.hypot(bx - ax, by - ay); }

  /** Deterministic PRNG so attract mode and level jitter replay identically. */
  function rng(seed) {
    let s = seed >>> 0 || 1;
    return function () {
      s ^= s << 13; s >>>= 0;
      s ^= s >> 17;
      s ^= s << 5;  s >>>= 0;
      return s / 4294967296;
    };
  }

  function pick(arr, r) {
    return arr[Math.floor((r || Math.random)() * arr.length) % arr.length];
  }

  /** Frame-rate independent easing toward a value. */
  function damp(a, b, lambda, dt) { return lerp(a, b, 1 - Math.exp(-lambda * dt)); }

  function fmt(n, width) {
    let s = String(Math.max(0, Math.floor(n)));
    while (s.length < width) s = '0' + s;
    return s;
  }

  /** A frame-driven animation player shared by every animated entity. */
  function Anim(table) {
    this.table = table || {};
    this.name = null;
    this.t = 0;
    this.frame = 0;
    this.done = false;
  }
  Anim.prototype.play = function (name, restart) {
    if (this.name === name && !restart) return;
    if (!this.table[name]) return;
    this.name = name; this.t = 0; this.frame = 0; this.done = false;
  };
  Anim.prototype.update = function (dt) {
    const a = this.table[this.name];
    if (!a) return;
    this.t += dt;
    const step = 1 / a.fps;
    while (this.t >= step) {
      this.t -= step;
      if (this.frame + 1 >= a.frames.length) {
        if (a.loop) this.frame = 0; else { this.done = true; break; }
      } else this.frame++;
    }
  };
  Anim.prototype.key = function () {
    const a = this.table[this.name];
    return a ? a.frames[Math.min(this.frame, a.frames.length - 1)] : null;
  };

  return { clamp, lerp, sign, approach, aabb, dist, rng, pick, damp, fmt, Anim };
})();
