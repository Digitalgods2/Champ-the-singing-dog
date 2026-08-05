/* hud.js -- the status strip and in-play overlays.
 *
 * The HUD lives entirely in the reserved 120px band at the top of the screen so
 * it never covers the play area. It is laid out as a row of fixed cells with
 * explicit x positions, which is the only reliable way to keep the readouts
 * from colliding once scores get long.
 *
 * Transient state that would not fit (chain multiplier, Super Sniffer) is drawn
 * just under the strip instead of squeezed into it.
 */
window.CH = window.CH || {};

CH.hud = (function () {
  'use strict';

  // Cell origins across the 1920px strip. Keep these sorted and spaced.
  const X = {
    score: 40,
    high: 350,
    lives: 690,
    nerve: 900,
    gas: 1042,
    jet: 1268,
    cheese: 1452,
    stage: 1880      // right-aligned
  };

  const LABEL = { size: 22, color: 'rgba(255,255,255,0.6)', track: 2 };

  function draw(game, world) {
    const R = CH.render;
    const ctx = R.ctx;
    const H = R.HUD_H;

    // backing strip
    ctx.save();
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(10,7,20,0.97)');
    g.addColorStop(1, 'rgba(10,7,20,0.78)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, R.W, H);
    ctx.fillStyle = 'rgba(92,232,255,0.45)';
    ctx.fillRect(0, H - 3, R.W, 3);
    ctx.restore();

    // --- score --------------------------------------------------------------
    R.text('1UP', X.score, 30, { size: 22, color: '#5CE8FF', track: 3 });
    R.text(CH.util.fmt(game.score.value, 7), X.score, 76,
           { size: 44, color: '#FFFFFF', glow: '#5CE8FF' });

    // --- high score ---------------------------------------------------------
    R.text('HIGH SCORE', X.high, 30, { size: 22, color: '#FF9CBC', track: 3 });
    R.text(CH.util.fmt(Math.max(CH.storage.best(), game.score.value), 7), X.high, 76,
           { size: 44, color: '#FFFFFF', glow: '#FF9CBC' });

    if (!world) return;

    // --- lives --------------------------------------------------------------
    R.text('LIVES', X.lives, 30, LABEL);
    const lifeKey = CH.assets.anims('champ').idle.frames[0];
    for (let i = 0; i < Math.min(game.score.lives, 5); i++) {
      R.sprite(lifeKey, X.lives + 20 + i * 44, 100, { scale: 0.3, ax: 0.5, ay: 1 });
    }
    if (game.score.lives > 5) {
      R.text('+' + (game.score.lives - 5), X.lives + 20 + 5 * 44, 78,
             { size: 24, color: '#FFD21E' });
    }

    // --- nerve (how many squirrel bumps are left) ---------------------------
    R.text('NERVE', X.nerve, 30, LABEL);
    for (let i = 0; i < CH.Champ.MAX_FLUSTER; i++) {
      const on = i < world.champ.fluster;
      R.roundRect(X.nerve + i * 36, 52, 28, 28, 9,
                  on ? '#F03028' : 'rgba(255,255,255,0.12)', '#130E1E', 3);
    }

    // --- gas meter ----------------------------------------------------------
    const champ = world.champ;
    const ready = champ.gasCooldown <= 0;
    const gasCol = {
      green: '#7CE04A', blue: '#5CB4FF', yellow: '#FFD21E',
      purple: '#B478FF', rainbow: '#FF7ACF'
    }[champ.gasType] || '#7CE04A';

    R.text('GAS', X.gas, 30, LABEL);
    const pct = 1 - CH.util.clamp(champ.gasCooldown / CH.Champ.GAS_COOLDOWN, 0, 1);
    R.bar(X.gas, 52, 172, 26, pct, gasCol);
    // One status line only. A special cloud names itself (the bar colour and
    // fill already show whether it is charged), so nothing overlaps.
    const special = champ.gasType !== 'green';
    const status = special
      ? champ.gasType.toUpperCase() + ' x' + champ.gasCharges
      : (ready ? 'READY' : 'CHARGING');
    R.text(status, X.gas, 98, {
      size: 20,
      color: (ready || special) ? gasCol : 'rgba(255,255,255,0.4)',
      glow: (ready || special) ? gasCol : null,
      track: 2
    });

    // --- jet tank -----------------------------------------------------------
    const jetReady = champ.jetCooldown <= 0 && champ.jetCharges > 0;
    R.text('JET', X.jet, 30, LABEL);
    if (champ.jetCharges > 0) {
      for (let i = 0; i < Math.min(champ.jetCharges, 4); i++) {
        R.roundRect(X.jet + i * 30, 52, 22, 28, 7,
                    jetReady ? '#FF4A5A' : '#7A2430', '#130E1E', 3);
      }
      if (champ.jetCharges > 4) {
        R.text('+' + (champ.jetCharges - 4), X.jet + 4 * 30 + 4, 68,
               { size: 22, color: '#FF4A5A' });
      }
      R.text(jetReady ? 'V FIRE' : 'RECHARGE', X.jet, 98, {
        size: 18, color: jetReady ? '#FF9C3A' : 'rgba(255,255,255,0.35)',
        glow: jetReady ? '#FF4A5A' : null, track: 1
      });
    } else {
      for (let i = 0; i < 3; i++) {
        R.roundRect(X.jet + i * 30, 52, 22, 28, 7, 'rgba(255,255,255,0.10)',
                    '#130E1E', 3);
      }
      R.text('NO FUEL', X.jet, 98,
             { size: 18, color: 'rgba(255,255,255,0.3)', track: 1 });
    }

    // --- cheese remaining ---------------------------------------------------
    R.text('CHEESE', X.cheese, 30, LABEL);
    const cheeseKey = CH.assets.anims('cheese').wedge.frames[0];
    R.sprite(cheeseKey, X.cheese + 20, 92, { scale: 0.42, ax: 0.5, ay: 1 });
    R.text('x' + world.cheeseRemaining(), X.cheese + 52, 70, {
      size: 34, color: '#FFD21E', glow: '#FFD21E'
    });

    // --- stage + timer (right aligned) --------------------------------------
    const stageLabel = 'STAGE ' + (world.stageIndex + 1) +
                       (world.loop > 0 ? '-' + (world.loop + 1) : '');
    R.text(stageLabel, X.stage, 30,
           { size: 22, align: 'right', color: '#FFD21E', track: 3 });
    const urgent = world.time < 20;
    R.text(CH.util.fmt(Math.ceil(world.time), 3), X.stage, 76, {
      size: 44, align: 'right',
      color: urgent ? '#F03028' : '#FFFFFF',
      glow: urgent ? '#F03028' : '#FFD21E'
    });

    drawUnderStrip(world, champ);
    drawMessages(world);
  }

  /** Extras that would overcrowd the strip, drawn just beneath it. */
  function drawUnderStrip(world, champ) {
    const R = CH.render;
    const y = R.HUD_H + 34;

    if (world.chain.count > 1) {
      const m = world.chain.multiplier();
      R.text('CHEESE CHAIN x' + m, 40, y, {
        size: 30, color: '#FF9CBC', glow: '#FF9CBC', track: 2
      });
      R.bar(40, y + 20, 200, 10, world.chain.timer / CH.Cheese.CHAIN_WINDOW, '#FF9CBC');
    }

    if (champ.superSniffer > 0) {
      R.text('SUPER SNIFFER', R.W - 40, y, {
        size: 30, align: 'right', color: '#FFE066', glow: '#FFE066', track: 2
      });
      R.bar(R.W - 240, y + 20, 200, 10, champ.superSniffer / 14, '#FFE066');
    }

    // danger indicator -- a squirrel is running off with cheese
    if (world.dangerT > 0) {
      const ctx = R.ctx;
      const a = 0.4 + 0.6 * Math.abs(Math.sin(world.dangerT * 12));
      ctx.save();
      ctx.globalAlpha = a;
      R.text('! SQUIRREL HAS CHEESE !', R.W / 2, y + 6, {
        size: 34, align: 'center', color: '#F03028', glow: '#F03028', track: 3
      });
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = a * 0.22;
      ctx.strokeStyle = '#F03028';
      ctx.lineWidth = 14;
      ctx.strokeRect(7, R.HUD_H + 7, R.W - 14, R.PLAY_H - 14);
      ctx.restore();
    }
  }

  function drawMessages(world) {
    const R = CH.render;
    const list = world.messages;
    for (let i = list.length - 1; i >= 0; i--) {
      const m = list[i];
      m.t -= 1 / 60;
      if (m.t <= 0) { list.splice(i, 1); continue; }
      const idx = list.length - 1 - i;
      const a = CH.util.clamp(m.t / 0.4, 0, 1);
      R.ctx.save();
      R.ctx.globalAlpha = a;
      R.text(m.str, R.W / 2, R.HUD_H + 110 + idx * 52, {
        size: 40, align: 'center', color: '#FFFFFF', glow: '#5CE8FF', track: 2
      });
      R.ctx.restore();
    }
  }

  return { draw, X };
})();
