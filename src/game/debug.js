/* debug.js -- developer menu, hidden from the normal front end.
 *
 * Opened with the backtick key during play. It is never reachable from the
 * title or attract screens, so a player at a cabinet cannot stumble into it.
 */
window.CH = window.CH || {};

CH.debug = (function () {
  'use strict';

  const state = {
    open: false,
    showBoxes: false,
    invulnerable: false,
    freezeSquirrels: false,
    revealAll: false,
    cursor: 0
  };

  const ITEMS = [
    { label: 'STAGE SELECT',      kind: 'stage' },
    { label: 'GRANT GAS UPGRADE', kind: 'gas' },
    { label: 'SHOW COLLISION BOXES', kind: 'toggle', key: 'showBoxes' },
    { label: 'FREEZE SQUIRRELS',  kind: 'toggle', key: 'freezeSquirrels' },
    { label: 'INVULNERABLE',      kind: 'toggle', key: 'invulnerable' },
    { label: 'REVEAL ALL CHEESE', kind: 'action', act: 'reveal' },
    { label: 'SKIP STAGE',        kind: 'action', act: 'skip' },
    { label: 'TOGGLE SCANLINES',  kind: 'action', act: 'scanlines' },
    { label: 'CLOSE',             kind: 'close' }
  ];

  const GAS_CYCLE = ['green', 'blue', 'yellow', 'purple', 'rainbow'];
  let gasIndex = 0;
  let stagePick = 0;

  function toggle() { state.open = !state.open; state.cursor = 0; }

  function update(game, input) {
    if (!state.open) return false;
    const world = game.world;

    if (input.pressed('up')) state.cursor = (state.cursor + ITEMS.length - 1) % ITEMS.length;
    if (input.pressed('down')) state.cursor = (state.cursor + 1) % ITEMS.length;

    const item = ITEMS[state.cursor];
    if (item.kind === 'stage') {
      if (input.pressed('left')) stagePick = (stagePick + CH.levels.count() - 1) % CH.levels.count();
      if (input.pressed('right')) stagePick = (stagePick + 1) % CH.levels.count();
    }
    if (item.kind === 'gas') {
      if (input.pressed('left')) gasIndex = (gasIndex + GAS_CYCLE.length - 1) % GAS_CYCLE.length;
      if (input.pressed('right')) gasIndex = (gasIndex + 1) % GAS_CYCLE.length;
    }

    if (input.pressed('jump') || input.pressed('start')) {
      switch (item.kind) {
        case 'toggle':
          state[item.key] = !state[item.key];
          break;
        case 'stage':
          game.startStage(stagePick, 0);
          state.open = false;
          break;
        case 'gas':
          if (world) world.champ.giveGas(GAS_CYCLE[gasIndex], 9);
          break;
        case 'close':
          state.open = false;
          break;
        case 'action':
          if (item.act === 'reveal' && world) {
            world.cheese.forEach(function (c) { c.hidden = false; });
            world.vaultOpen = true;
            world.message('ALL CHEESE REVEALED');
          } else if (item.act === 'skip' && world) {
            world.cheese.forEach(function (c) { if (!c.fake) c.collected = true; });
            world.vaultOpen = true;
          } else if (item.act === 'scanlines') {
            CH.render.toggleScanlines();
          }
          break;
      }
    }
    return true;
  }

  /** Applied every frame while the menu's toggles are active. */
  function apply(world) {
    if (!world) return;
    if (state.invulnerable) world.champ.invuln = Math.max(world.champ.invuln, 0.2);
    if (state.freezeSquirrels) {
      world.squirrels.forEach(function (s) { s.freezeTimer = Math.max(s.freezeTimer, 0.2); });
    }
    if (state.revealAll) world.cheese.forEach(function (c) { c.hidden = false; });
  }

  function draw(game) {
    if (!state.open) return;
    const R = CH.render;
    const ctx = R.ctx;
    const w = 720, h = ITEMS.length * 56 + 130;
    const x = R.W / 2 - w / 2, y = R.H / 2 - h / 2;

    ctx.save();
    ctx.globalAlpha = 0.94;
    R.roundRect(x, y, w, h, 18, '#0a0716', '#46D83C', 4);
    ctx.restore();

    R.text('DEBUG MENU', R.W / 2, y + 46,
           { size: 40, align: 'center', color: '#46D83C', glow: '#46D83C', track: 4 });

    ITEMS.forEach(function (item, i) {
      const sel = i === state.cursor;
      let label = item.label;
      if (item.kind === 'stage') label += '  < ' + (stagePick + 1) + ' >';
      if (item.kind === 'gas') label += '  < ' + GAS_CYCLE[gasIndex].toUpperCase() + ' >';
      if (item.kind === 'toggle') label += state[item.key] ? '  [ON]' : '  [OFF]';
      R.text((sel ? '> ' : '  ') + label, x + 44, y + 108 + i * 56, {
        size: 28,
        color: sel ? '#FFD21E' : 'rgba(255,255,255,0.75)',
        glow: sel ? '#FFD21E' : null
      });
    });

    R.text('BACKTICK CLOSES  -  ARROWS MOVE  -  SPACE SELECTS', R.W / 2, y + h - 26, {
      size: 20, align: 'center', color: 'rgba(255,255,255,0.45)'
    });
  }

  return { state, toggle, update, apply, draw,
           get open() { return state.open; },
           get showBoxes() { return state.showBoxes; } };
})();
