/* audioui.js -- the always-visible sound control.
 *
 * A speaker button and a volume slider pinned to the bottom-right corner. It is
 * drawn on every screen (title, play, menus) so sound is always one click away
 * rather than buried behind a keyboard shortcut nobody discovers.
 *
 * Faded back when idle so it does not compete with the game, and brought fully
 * opaque on hover. The keyboard bindings (M, [ and ]) do the same thing and
 * stay available.
 */
window.CH = window.CH || {};

CH.audioUI = (function () {
  'use strict';

  const U = CH.util;

  // Panel geometry in the fixed 1920x1080 space.
  // Lifted clear of the very bottom edge so the label is not crammed against it.
  const W = 306, H = 66;
  const X = 1920 - W - 26;
  const Y = 1080 - H - 26;

  const BTN = { x: X + 12, y: Y + 8, w: 48, h: 48 };
  const BAR = { x: X + 74, y: Y + 20, w: 214, h: 16 };

  let dragging = false;
  let hoverT = 0;
  let flashT = 0;          // brief highlight when changed by keyboard

  function hovered(input) {
    return input.mouseOver(X, Y, W, H);
  }

  function update(input) {
    const over = hovered(input);
    hoverT = U.clamp(hoverT + (over ? 0.12 : -0.08), 0, 1);
    if (flashT > 0) flashT -= 1 / 60;

    // speaker button toggles mute
    if (input.mouseClicked() && input.mouseOver(BTN.x, BTN.y, BTN.w, BTN.h)) {
      CH.audio.toggleMute();
      CH.audio.play('menu_blip');
      flash();
      return;
    }

    // Click or drag anywhere along the slider. The click has to apply the value
    // immediately: on a quick tap the button is already released by the time
    // the next update runs, so waiting for the drag branch would do nothing.
    if (input.mouseClicked() &&
        input.mouseOver(BAR.x - 8, BAR.y - 14, BAR.w + 16, BAR.h + 28)) {
      dragging = true;
      applyVolumeFromPointer(input);
    }
    if (!input.mouseDown()) dragging = false;
    if (dragging) applyVolumeFromPointer(input);
  }

  function applyVolumeFromPointer(input) {
    const m = input.mousePos();
    const v = U.clamp((m.x - BAR.x) / BAR.w, 0, 1);
    CH.audio.setVolume(v);
    if (v > 0 && CH.audio.isMuted()) CH.audio.setMuted(false);
    flash();
  }

  /** Called when volume changes from the keyboard, so the widget acknowledges it. */
  function flash() { flashT = 0.5; }

  function draw() {
    const R = CH.render;
    const ctx = R.ctx;
    const muted = CH.audio.isMuted();
    const vol = CH.audio.getVolume();
    const alpha = 0.34 + hoverT * 0.62 + (flashT > 0 ? 0.25 : 0);

    ctx.save();
    ctx.globalAlpha = Math.min(1, alpha);

    R.roundRect(X, Y, W, H, 14, 'rgba(10,7,20,0.82)',
                muted ? 'rgba(240,48,40,0.75)' : 'rgba(92,232,255,0.55)', 3);

    // --- speaker icon ------------------------------------------------------
    const cx = BTN.x + 20, cy = BTN.y + BTN.h / 2;
    const col = muted ? '#F03028' : '#5CE8FF';
    ctx.fillStyle = col;
    ctx.strokeStyle = col;
    ctx.lineWidth = 3;
    ctx.beginPath();                       // cone
    ctx.moveTo(cx - 12, cy - 5);
    ctx.lineTo(cx - 5, cy - 5);
    ctx.lineTo(cx + 3, cy - 14);
    ctx.lineTo(cx + 3, cy + 14);
    ctx.lineTo(cx - 5, cy + 5);
    ctx.lineTo(cx - 12, cy + 5);
    ctx.closePath();
    ctx.fill();

    if (muted) {
      ctx.beginPath();                     // struck through
      ctx.moveTo(cx + 9, cy - 9);
      ctx.lineTo(cx + 23, cy + 9);
      ctx.moveTo(cx + 23, cy - 9);
      ctx.lineTo(cx + 9, cy + 9);
      ctx.stroke();
    } else {
      // waves, as many as the volume warrants
      const arcs = vol > 0.66 ? 3 : (vol > 0.33 ? 2 : (vol > 0.02 ? 1 : 0));
      for (let i = 0; i < arcs; i++) {
        ctx.beginPath();
        ctx.arc(cx + 4, cy, 9 + i * 6, -0.9, 0.9);
        ctx.stroke();
      }
    }

    // --- volume slider ------------------------------------------------------
    R.roundRect(BAR.x, BAR.y, BAR.w, BAR.h, BAR.h / 2, 'rgba(255,255,255,0.14)');
    if (!muted && vol > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(BAR.x, BAR.y, BAR.w * vol, BAR.h);
      ctx.clip();
      R.roundRect(BAR.x, BAR.y, BAR.w, BAR.h, BAR.h / 2, '#5CE8FF');
      ctx.restore();
    }
    // knob
    const kx = BAR.x + BAR.w * (muted ? 0 : vol);
    ctx.fillStyle = muted ? '#7A2430' : '#FFFFFF';
    ctx.strokeStyle = '#130E1E';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(kx, BAR.y + BAR.h / 2, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // --- label ---------------------------------------------------------------
    R.text(muted ? 'MUTED  -  CLICK OR PRESS M'
                 : 'VOLUME ' + Math.round(vol * 100) + '%    M  MUTE',
           BAR.x, Y + H - 14, {
      size: 17,
      color: muted ? 'rgba(240,48,40,0.9)' : 'rgba(255,255,255,0.55)',
      track: 1, outline: false
    });

    ctx.restore();
  }

  return { update, draw, flash, X: X, Y: Y, W: W, H: H };
})();
