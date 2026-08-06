/* main.js -- boot, asset loading and the fixed-step game loop.
 *
 * The loop uses a fixed 1/60s timestep with an accumulator so physics stays
 * identical regardless of display refresh rate, then draws once per frame.
 */
(function () {
  'use strict';

  const STEP = 1 / 60;
  const MAX_FRAME = 0.25;      // never simulate more than a quarter second at once

  let game = null;
  let last = 0;
  let acc = 0;
  let booted = false;
  let loadError = null;

  const canvas = document.getElementById('screen');
  const ctx = CH.render.init(canvas);

  function drawBootScreen(msg, pct) {
    const R = CH.render;
    R.clear('#07050c');
    R.text('CHAMP', R.W / 2, R.H / 2 - 90, {
      size: 150, align: 'center', color: '#FFD21E', glow: '#FF7A18',
      glowSize: 50, track: 10
    });
    R.text('THE SINGING DOG', R.W / 2, R.H / 2 + 10, {
      size: 48, align: 'center', color: '#5CE8FF', glow: '#5CE8FF', track: 8
    });
    if (pct !== undefined) {
      R.bar(R.W / 2 - 300, R.H / 2 + 90, 600, 26, pct, '#FFD21E');
    }
    R.text(msg, R.W / 2, R.H / 2 + 160, {
      size: 28, align: 'center', color: 'rgba(255,255,255,0.7)', track: 2
    });
  }

  function drawError(err) {
    const R = CH.render;
    R.clear('#1a0508');
    R.text('LOADING FAILED', R.W / 2, R.H / 2 - 60, {
      size: 60, align: 'center', color: '#F03028', glow: '#F03028', track: 4
    });
    const lines = [
      String(err && err.message ? err.message : err),
      '',
      'If you opened index.html directly, make sure',
      'assets/bundle.js exists (run: python tools/bundle_assets.py),',
      'or serve the folder: python -m http.server 8000'
    ];
    lines.forEach(function (l, i) {
      R.text(l, R.W / 2, R.H / 2 + 20 + i * 40, {
        size: 26, align: 'center', color: 'rgba(255,255,255,0.8)'
      });
    });
  }

  // --- audio needs a user gesture ------------------------------------------
  let audioReady = false;

  /**
   * Called on every user gesture, not just the first.
   *
   * An AudioContext can be created and still sit `suspended` under the autoplay
   * policy, which is indistinguishable from a broken game -- everything reports
   * ready, nothing makes a sound. Re-running unlock() on each gesture gives it
   * another chance to resume, so the player's next click always fixes it.
   */
  function unlockAudio() {
    const first = !audioReady;
    audioReady = true;
    CH.audio.unlock().then(function () {
      CH.audio.resume();
      if (!game) return;
      if (game.state === 'attract') game.startDemoAudio();
      else if (game.state === 'ready' || game.state === 'play') game.startGameplayAudio();
      else if (first && game.state === 'coin') CH.audio.play('menu_blip');
    });
  }

  ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) {
    window.addEventListener(ev, unlockAudio, { once: false });
  });

  // --- boot -----------------------------------------------------------------
  drawBootScreen('LOADING...', 0);

  CH.assets.load(function (p) {
    const pct = p.total ? p.loaded / p.total : 0;
    drawBootScreen('LOADING ' + p.label.toUpperCase() + '  ' +
                   Math.round(pct * 100) + '%', pct);
  }).then(function () {
    game = new CH.Game();
    CH.game = game;
    booted = true;
    last = performance.now();
    requestAnimationFrame(frame);
    // The desktop build turns Chromium's autoplay policy off, so there is no
    // gesture to wait for -- start the audio immediately and the demo comes up
    // with music, no "click to enable sound" prompt.
    if (window.CHAMP_NATIVE && window.CHAMP_NATIVE.autoplay) unlockAudio();
  }).catch(function (err) {
    loadError = err;
    console.error('[champ] asset load failed', err);
    drawError(err);
  });

  // --- loop -----------------------------------------------------------------
  function frame(now) {
    requestAnimationFrame(frame);
    if (!booted) return;

    let dt = (now - last) / 1000;
    last = now;
    if (dt > MAX_FRAME) dt = MAX_FRAME;
    acc += dt;

    let steps = 0;
    while (acc >= STEP && steps < 5) {
      CH.input.update();
      game.update(STEP);
      acc -= STEP;
      steps++;
    }
    // Deliberately no input.update() when steps === 0. On a display faster than
    // 60Hz that extra call rotated the edge state on frames the game never
    // simulated, silently swallowing presses and clicks.

    game.draw(dt);
  }

  // Keep the fixed canvas scaled correctly if the window changes.
  window.addEventListener('resize', function () { CH.render.resize(); });

  // Pause the music when the tab loses focus so it does not play unattended.
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) CH.audio.stopMusic();
    else if (game && (game.state === 'ready' || game.state === 'play') && game.world) {
      game.startGameplayAudio();
    }
  });
})();
