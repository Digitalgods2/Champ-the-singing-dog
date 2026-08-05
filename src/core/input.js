/* input.js -- keyboard and gamepad, normalised into named actions.
 *
 * Every system asks about actions ("jump", "gas") rather than raw key codes, so
 * rebinding and gamepad support stay in one place.
 */
window.CH = window.CH || {};

CH.input = (function () {
  'use strict';

  const BINDINGS = {
    left:    ['ArrowLeft', 'KeyA'],
    right:   ['ArrowRight', 'KeyD'],
    up:      ['ArrowUp', 'KeyW'],
    down:    ['ArrowDown', 'KeyS'],
    jump:    ['Space'],
    gas:     ['KeyZ'],
    gasAuto: ['KeyJ'],
    act:     ['KeyX', 'KeyK'],
    jet:     ['KeyV', 'KeyL'],
    start:   ['Enter', 'NumpadEnter'],
    mute:    ['KeyM'],
    restart: ['KeyR'],
    debug:   ['Backquote'],
    help:    ['F1', 'KeyH', 'Slash'],
    quit:    ['Escape'],
    scores:  ['KeyT'],
    coin:    ['KeyC', 'Digit5'],
    volUp:   ['BracketRight'],
    volDown: ['BracketLeft']
  };

  // Standard gamepad mapping: face buttons, d-pad, sticks.
  const PAD_BUTTONS = {
    jump: [0], gas: [2], gasAuto: [4], act: [1, 3], jet: [5, 7],
    start: [9], coin: [8],
    help: [4, 6],
    up: [12], down: [13], left: [14], right: [15]
  };

  const state = {};
  const prev = {};
  const keys = {};
  let padIndex = null;
  let anyPressedFlag = false;

  // --- pointer -------------------------------------------------------------
  // The canvas is a fixed 1920x1080 buffer scaled by CSS, so client coordinates
  // have to be mapped back through its bounding box to be useful.
  const mouse = { x: -1, y: -1, down: false, inside: false };
  // A press is latched by the event and released to exactly one update() tick.
  // Deriving the edge from `down` alone does not work: the handler sets `down`
  // between frames, so by the time update() copies it into a "previous" field
  // the two are already equal and the edge has vanished.
  let pendingClick = false;
  let clickEdge = false;

  // Typed characters, latched the same way, so screens like the high-score
  // entry can just take a name instead of making the player scroll a wheel.
  let typedPending = [];
  let typedFrame = [];

  function toGameSpace(e) {
    const cv = document.getElementById('screen');
    if (!cv) return null;
    const r = cv.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return {
      x: (e.clientX - r.left) / r.width * cv.width,
      y: (e.clientY - r.top) / r.height * cv.height
    };
  }

  window.addEventListener('mousemove', function (e) {
    const p = toGameSpace(e);
    if (!p) return;
    mouse.x = p.x; mouse.y = p.y;
    mouse.inside = p.x >= 0 && p.y >= 0 && p.x <= 1920 && p.y <= 1080;
  });
  window.addEventListener('mousedown', function (e) {
    if (e.button !== 0) return;
    const p = toGameSpace(e);
    if (p) { mouse.x = p.x; mouse.y = p.y; }
    mouse.down = true;
    pendingClick = true;
  });
  window.addEventListener('mouseup', function (e) {
    if (e.button !== 0) return;
    mouse.down = false;
  });
  window.addEventListener('mouseleave', function () { mouse.inside = false; });

  Object.keys(BINDINGS).forEach(function (a) { state[a] = false; prev[a] = false; });

  function onKey(e, down) {
    // Keep the browser's own shortcuts, but stop the page scrolling.
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(e.code) >= 0) {
      e.preventDefault();
    }
    keys[e.code] = down;
    if (down) anyPressedFlag = true;
  }

  window.addEventListener('keydown', function (e) {
    if (!e.repeat) onKey(e, true);
    if (e.key && e.key.length === 1) {
      const ch = e.key.toUpperCase();
      if (/[A-Z0-9 ]/.test(ch)) typedPending.push(ch);
    } else if (e.code === 'Backspace') {
      typedPending.push('');
    }
  });
  window.addEventListener('keyup', function (e) { onKey(e, false); });
  window.addEventListener('blur', function () {
    Object.keys(keys).forEach(function (k) { keys[k] = false; });
  });
  window.addEventListener('gamepadconnected', function (e) { padIndex = e.gamepad.index; });
  window.addEventListener('gamepaddisconnected', function () { padIndex = null; });

  function pollPad() {
    if (!navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    if (padIndex !== null && pads[padIndex]) return pads[padIndex];
    for (let i = 0; i < pads.length; i++) if (pads[i]) { padIndex = i; return pads[i]; }
    return null;
  }

  /** Call once per frame, before any system reads input. */
  function update() {
    clickEdge = pendingClick;
    pendingClick = false;
    typedFrame = typedPending;
    typedPending = [];
    const pad = pollPad();
    Object.keys(BINDINGS).forEach(function (action) {
      prev[action] = state[action];
      let down = BINDINGS[action].some(function (code) { return !!keys[code]; });
      if (pad) {
        const bs = PAD_BUTTONS[action];
        if (bs) {
          down = down || bs.some(function (b) {
            return pad.buttons[b] && pad.buttons[b].pressed;
          });
        }
        const ax = pad.axes[0] || 0, ay = pad.axes[1] || 0;
        if (action === 'left') down = down || ax < -0.45;
        if (action === 'right') down = down || ax > 0.45;
        if (action === 'up') down = down || ay < -0.45;
        if (action === 'down') down = down || ay > 0.45;
      }
      state[action] = down;
      if (down && !prev[action]) anyPressedFlag = true;
    });
  }

  function held(a) { return !!state[a]; }
  function pressed(a) { return !!state[a] && !prev[a]; }
  function released(a) { return !state[a] && !!prev[a]; }
  function axis() { return (held('right') ? 1 : 0) - (held('left') ? 1 : 0); }
  function axisY() { return (held('down') ? 1 : 0) - (held('up') ? 1 : 0); }
  function anyPressed() { const v = anyPressedFlag; anyPressedFlag = false; return v; }
  function hasPad() { return pollPad() !== null; }

  function mousePos() { return mouse; }
  function mouseDown() { return mouse.down; }
  function mouseClicked() { return clickEdge; }
  function typed() { return typedFrame; }
  function mouseOver(x, y, w, h) {
    return mouse.x >= x && mouse.x <= x + w && mouse.y >= y && mouse.y <= y + h;
  }

  /** Used by attract mode so a simulated player can drive Champ. */
  function inject(action, down) { state[action] = down; }

  return { update, held, pressed, released, axis, axisY, anyPressed, hasPad,
           inject, mousePos, mouseDown, mouseClicked, mouseOver, typed, BINDINGS };
})();
