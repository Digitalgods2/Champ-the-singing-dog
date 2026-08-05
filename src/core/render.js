/* render.js -- canvas setup, scaling and drawing helpers.
 *
 * The game renders at a fixed 1920x1080 internal resolution and is scaled to
 * fit the window with smooth filtering. Text is drawn with the browser's own
 * font rasteriser (heavy sans stack, layered strokes and glow) rather than a
 * bitmap font, which stays sharp at any display size.
 */
window.CH = window.CH || {};

CH.render = (function () {
  'use strict';

  const W = 1920, H = 1080;
  const HUD_H = 120;                    // reserved strip along the top
  const PLAY_Y = HUD_H;
  const PLAY_H = H - HUD_H;             // 960 = 10 tiles of 96

  const FONT = '"Arial Black", "Helvetica Neue", Impact, system-ui, sans-serif';

  let canvas = null, ctx = null;
  let shakeT = 0, shakeMag = 0;
  let flashT = 0, flashCol = '#fff';
  let scanlines = true;

  function init(el) {
    canvas = el;
    canvas.width = W;
    canvas.height = H;
    ctx = canvas.getContext('2d', { alpha: false });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    resize();
    window.addEventListener('resize', resize);
    return ctx;
  }

  /** Letterbox the fixed-resolution canvas into whatever window we are given.
   *
   *  The page chrome below the canvas (the controls hint) and the cabinet
   *  padding have to come out of the available height. Without that the canvas
   *  is sized to the full window, overflows, and the bottom of the screen --
   *  including anything anchored there -- ends up scrolled out of reach. */
  function resize() {
    const hint = document.getElementById('hint');
    const hintH = (hint && hint.offsetHeight) ? hint.offsetHeight + 16 : 0;
    const chrome = 34;                    // wrapper padding + border
    const aw = Math.max(320, window.innerWidth - chrome);
    const ah = Math.max(240, window.innerHeight - chrome - hintH);
    const scale = Math.min(aw / W, ah / H);
    canvas.style.width = Math.floor(W * scale) + 'px';
    canvas.style.height = Math.floor(H * scale) + 'px';
  }

  function clear(col) {
    ctx.fillStyle = col || '#07050c';
    ctx.fillRect(0, 0, W, H);
  }

  function shake(mag, dur) { shakeMag = Math.max(shakeMag, mag); shakeT = Math.max(shakeT, dur); }
  function flash(col, dur) { flashCol = col; flashT = dur; }

  function beginWorld(dt) {
    ctx.save();
    if (shakeT > 0) {
      shakeT -= dt;
      const m = shakeMag * Math.min(1, shakeT * 4);
      ctx.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
      if (shakeT <= 0) shakeMag = 0;
    }
  }
  function endWorld() { ctx.restore(); }

  /** Draw a spritesheet frame, anchored bottom-centre by default. */
  function sprite(name, x, y, opts) {
    const f = CH.assets.frame(name);
    if (!f || !f.img) return;
    opts = opts || {};
    const sx = opts.scale === undefined ? 1 : opts.scale;
    const sy = opts.scaleY === undefined ? sx : opts.scaleY;
    const w = f.w * sx, h = f.h * sy;
    const ax = opts.ax === undefined ? 0.5 : opts.ax;
    const ay = opts.ay === undefined ? 1.0 : opts.ay;
    const dx = x - w * ax, dy = y - h * ay;

    ctx.save();
    if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
    if (opts.flip || opts.rot) {
      ctx.translate(x, y - h * ay + h * ay);
      if (opts.rot) {
        ctx.translate(0, -h * ay + h * ay);
        ctx.rotate(opts.rot);
      }
      ctx.scale(opts.flip ? -1 : 1, 1);
      ctx.drawImage(f.img, f.x, f.y, f.w, f.h,
                    -w * (opts.flip ? (1 - ax) : ax), -h * ay, w, h);
    } else {
      ctx.drawImage(f.img, f.x, f.y, f.w, f.h, dx, dy, w, h);
    }
    ctx.restore();
  }

  /** Draw a frame with an additive glow pass -- cheese, gas, the nose. */
  function spriteGlow(name, x, y, opts, glowCol, glowAmt) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = glowAmt;
    sprite(name, x, y, opts);
    ctx.restore();
    sprite(name, x, y, opts);
  }

  // --- text ------------------------------------------------------------------

  function setFont(size, weight) {
    ctx.font = (weight || 900) + ' ' + size + 'px ' + FONT;
    ctx.textBaseline = 'middle';
  }

  /**
   * Arcade-style text: dark outline, solid fill, optional neon glow.
   * `align` is 'left' | 'center' | 'right'.
   */
  function text(str, x, y, opts) {
    opts = opts || {};
    const size = opts.size || 40;
    setFont(size, opts.weight);
    ctx.textAlign = opts.align || 'left';
    const track = opts.track || 0;
    const draw = track ? drawTracked : drawPlain;

    ctx.save();
    if (opts.glow) {
      ctx.shadowColor = opts.glow;
      ctx.shadowBlur = opts.glowSize || size * 0.7;
    }
    if (opts.outline !== false) {
      ctx.lineWidth = opts.outlineWidth || Math.max(3, size * 0.14);
      ctx.strokeStyle = opts.outlineColor || '#0d0916';
      ctx.lineJoin = 'round';
      draw(str, x, y, track, true);
    }
    ctx.shadowBlur = opts.glow ? (opts.glowSize || size * 0.7) * 0.5 : 0;
    ctx.fillStyle = opts.color || '#ffffff';
    draw(str, x, y, track, false);
    ctx.restore();
  }

  function drawPlain(str, x, y, track, stroke) {
    if (stroke) ctx.strokeText(str, x, y); else ctx.fillText(str, x, y);
  }

  /** Letter-spaced text -- gives menus that wide cabinet-marquee look. */
  function drawTracked(str, x, y, track, stroke) {
    const widths = [];
    let total = 0;
    for (let i = 0; i < str.length; i++) {
      const w = ctx.measureText(str[i]).width;
      widths.push(w);
      total += w + track;
    }
    total -= track;
    let cx = x;
    if (ctx.textAlign === 'center') cx = x - total / 2;
    else if (ctx.textAlign === 'right') cx = x - total;
    const saved = ctx.textAlign;
    ctx.textAlign = 'left';
    for (let i = 0; i < str.length; i++) {
      if (stroke) ctx.strokeText(str[i], cx, y); else ctx.fillText(str[i], cx, y);
      cx += widths[i] + track;
    }
    ctx.textAlign = saved;
  }

  function measure(str, size, weight, track) {
    setFont(size, weight);
    let w = ctx.measureText(str).width;
    if (track) w += track * Math.max(0, str.length - 1);
    return w;
  }

  // --- shapes ----------------------------------------------------------------

  function rect(x, y, w, h, col) { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); }

  function roundRect(x, y, w, h, r, fill, stroke, lw) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 3; ctx.stroke(); }
  }

  function bar(x, y, w, h, pct, fillCol, backCol) {
    roundRect(x, y, w, h, h / 2, backCol || 'rgba(0,0,0,0.55)');
    if (pct > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w * CH.util.clamp(pct, 0, 1), h);
      ctx.clip();
      roundRect(x, y, w, h, h / 2, fillCol);
      ctx.restore();
    }
    roundRect(x, y, w, h, h / 2, null, 'rgba(255,255,255,0.25)', 2);
  }

  // --- post ------------------------------------------------------------------

  /** A restrained CRT pass: soft scanlines, vignette and a rare flicker.
   *  Subtle on purpose -- the art is high resolution and heavy scanlines
   *  would just smear it. */
  function post(dt) {
    if (flashT > 0) {
      flashT -= dt;
      ctx.save();
      ctx.globalAlpha = CH.util.clamp(flashT * 6, 0, 0.7);
      ctx.fillStyle = flashCol;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    if (scanlines) {
      ctx.save();
      ctx.globalAlpha = 0.09;
      ctx.fillStyle = '#000';
      for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 2);
      ctx.restore();
      if (Math.random() < 0.012) {
        ctx.save();
        ctx.globalAlpha = 0.05;
        ctx.fillStyle = '#8fa8ff';
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
    }
    // vignette
    const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.78);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  function toggleScanlines() { scanlines = !scanlines; return scanlines; }

  return {
    init, resize, clear, sprite, spriteGlow, text, measure, rect, roundRect, bar,
    shake, flash, beginWorld, endWorld, post, toggleScanlines,
    get ctx() { return ctx; },
    W: W, H: H, HUD_H: HUD_H, PLAY_Y: PLAY_Y, PLAY_H: PLAY_H, FONT: FONT
  };
})();
