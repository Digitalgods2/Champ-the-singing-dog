/* main.js -- the Electron shell around the browser game.
 *
 * The game itself is untouched: the same index.html, src/ and assets/ that run
 * in a browser run here. This file only provides the cabinet around them.
 *
 * Three things it does that a browser cannot:
 *
 *   1. Serves the game over a custom `champ://` scheme instead of file://.
 *      fetch() works there, so assets.js takes its normal path and reads the
 *      real files in assets/ -- the 15 MB base64 bundle is never needed and is
 *      excluded from the build.
 *   2. Turns off the autoplay policy, so the demo music starts on its own and
 *      the "click anywhere to enable sound" prompt never has to appear.
 *   3. Disables background throttling, so requestAnimationFrame keeps running
 *      at full rate even when the window is not focused.
 */
'use strict';

const { app, BrowserWindow, Menu, protocol, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const ROOT = path.join(__dirname, '..');        // the game folder
const SCHEME = 'champ';
const START_URL = SCHEME + '://game/index.html';
const SMOKE = process.argv.includes('--smoke-test');

// Only hand http(s) URLs to the OS. file:, javascript:, smb: and friends can
// launch local handlers or read disk, which is never what "open in the browser"
// is supposed to do.
const ALLOWED_EXTERNAL_PROTOCOLS = { 'http:': true, 'https:': true };

function parseUrl(raw) {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    return new URL(raw);
  } catch (err) {
    return null;
  }
}

function isAppUrl(raw) {
  const parsed = parseUrl(raw);
  return !!(parsed && parsed.protocol === SCHEME + ':');
}

function openExternalSafe(raw) {
  const parsed = parseUrl(raw);
  if (!parsed) {
    console.error('[champ] blocked external URL (unparseable): ' + String(raw));
    return;
  }
  if (!ALLOWED_EXTERNAL_PROTOCOLS[parsed.protocol] || !parsed.hostname) {
    console.error('[champ] blocked external URL (' + parsed.protocol + '): ' + parsed.href);
    return;
  }
  shell.openExternal(parsed.href).catch(function (err) {
    console.error('[champ] failed to open external URL: ' + parsed.href +
                  ' (' + (err && err.message ? err.message : err) + ')');
  });
}

// Must run before app ready. `standard` gives us normal relative-URL
// resolution; `supportFetchAPI` is what assets.js needs for its manifests.
protocol.registerSchemesAsPrivileged([{
  scheme: SCHEME,
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true }
}]);

// Chromium's autoplay policy is what silences the attract-mode music in a
// browser. We own this window, so we can simply turn it off.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4', '.woff2': 'font/woff2'
};

function serve() {
  protocol.handle(SCHEME, async function (req) {
    // Query strings are the cache-busting ?v= stamps -- pathname drops them.
    const rel = decodeURIComponent(new URL(req.url).pathname).replace(/^\/+/, '');
    const file = path.normalize(path.join(ROOT, rel));

    // Never serve outside the game folder, whatever the URL claims.
    if (file !== ROOT && !file.startsWith(ROOT + path.sep)) {
      return new Response('forbidden', { status: 403 });
    }
    try {
      const data = await fs.promises.readFile(file);
      const body = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      return new Response(body, {
        status: 200,
        headers: {
          'content-type': MIME[path.extname(file).toLowerCase()] ||
                          'application/octet-stream',
          'cache-control': 'no-cache'
        }
      });
    } catch (err) {
      console.error('[champ] 404 ' + rel + ' (' + err.code + ')');
      return new Response('not found', { status: 404 });
    }
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1600,
    height: 940,
    minWidth: 800,
    minHeight: 500,
    backgroundColor: '#07050c',       // matches the game's letterbox
    title: 'CHAMP: THE SINGING DOG',
    show: false,
    autoHideMenuBar: true,
    icon: path.join(ROOT, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // A game loop must not be throttled just because the window lost focus.
      backgroundThrottling: false
    }
  });

  Menu.setApplicationMenu(null);

  win.once('ready-to-show', function () {
    win.show();
    if (!SMOKE) win.maximize();
  });

  // F11 fullscreen, F12 devtools, Ctrl+Q quit. ESC is deliberately left alone:
  // the game binds it to "quit to title" and stealing it would break that.
  win.webContents.on('before-input-event', function (event, input) {
    if (input.type !== 'keyDown') return;
    const key = (input.key || '').toLowerCase();
    if (input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      event.preventDefault();
    } else if (input.key === 'F12') {
      win.webContents.toggleDevTools();
      event.preventDefault();
    } else if (input.control && key === 'q') {
      event.preventDefault();
      app.quit();
    }
  });

  // Anything trying to open a new window or navigate away goes to the real
  // browser instead -- this window only ever shows the game. Unsafe schemes
  // are dropped rather than forwarded to shell.openExternal.
  win.webContents.setWindowOpenHandler(function (details) {
    openExternalSafe(details.url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', function (event, url) {
    if (!isAppUrl(url)) {
      event.preventDefault();
      openExternalSafe(url);
    }
  });
  win.webContents.on('will-redirect', function (event, url) {
    if (!isAppUrl(url)) {
      event.preventDefault();
      openExternalSafe(url);
    }
  });

  win.loadURL(START_URL);
  return win;
}

/**
 * `--smoke-test`: boot the packaged app, wait for the game to come up, print a
 * JSON report and exit. Verifies the real binary rather than the source tree --
 * a packaging mistake (missing asset, bad path, blocked fetch) shows up here
 * instead of in front of the player.
 */
function smokeTest(win) {
  const errors = [];
  win.webContents.on('console-message', function (e) {
    if (e.level === 'error' || e.level === 3) errors.push(e.message);
  });
  win.webContents.on('did-fail-load', function (_e, code, desc, url) {
    errors.push('did-fail-load ' + code + ' ' + desc + ' ' + url);
  });

  const PROBE = `(function () {
    try {
      if (!window.CH || !CH.game || !CH.assets.meta()) return null;
      const m = CH.assets.meta();

      // Every cheese placed in a stage must resolve to a real animation and a
      // real atlas frame. Renaming a cheese type touches the level data, the
      // Python art source and the generated manifest independently, so this is
      // where a half-finished rename shows up instead of as an invisible sprite
      // three stages in.
      const badCheese = [];
      const badRewards = [];
      CH.levels.STAGES.forEach(function (st, i) {
        (st.cheese || []).forEach(function (c) {
          const a = CH.assets.anims('cheese')[c.t];
          if (!a || !a.frames || !a.frames.length || !CH.assets.frame(a.frames[0])) {
            badCheese.push('stage' + (i + 1) + ':' + c.t);
          }
        });

        // Progress rewards are data-driven. Invalid or unreachable thresholds
        // would silently deny a promised life/time bonus, so fail the build.
        const total = (st.cheese || []).filter(function (c) { return c.t !== 'fake'; }).length;
        const rewards = st.rewards || {};
        let previous = 0;
        (rewards.livesAt || []).forEach(function (at) {
          if (!Number.isInteger(at) || at <= previous || at > total) {
            badRewards.push('stage' + (i + 1) + ':life@' + at);
          }
          previous = at;
        });
        previous = 0;
        (rewards.timeAt || []).forEach(function (reward) {
          if (!reward || !Number.isInteger(reward.cheese) || reward.cheese <= previous ||
              reward.cheese > total || !Number.isFinite(reward.seconds) || reward.seconds <= 0) {
            badRewards.push('stage' + (i + 1) + ':time@' +
                            (reward ? reward.cheese : '?'));
          }
          previous = reward && reward.cheese || previous;
        });
      });

      return {
        state: CH.game.state,
        badCheese: badCheese,
        badRewards: badRewards,
        cheeseTypes: Object.keys(CH.assets.anims('cheese')).length,
        sheets: Object.keys(m.sheets).length,
        backgrounds: (m.backgrounds || []).length,
        usedBase64Bundle: CH.assets.bundled,
        audioContext: CH.audio.contextState(),
        musicTrack: CH.audio.trackPlaying(),
        native: !!window.CHAMP_NATIVE,
        canvas: document.getElementById('screen').width + 'x' +
                document.getElementById('screen').height
      };
    } catch (e) { return { error: String(e) }; }
  })()`;

  const started = Date.now();
  const timer = setInterval(function () {
    win.webContents.executeJavaScript(PROBE, true).then(function (res) {
      const waited = Date.now() - started;
      if (!res && waited < 40000) return;
      clearInterval(timer);
      // Wait past the 12s coin-screen timer so the report covers attract mode
      // actually running -- that is where the demo music plays, and music is
      // the thing the autoplay switch exists to fix.
      setTimeout(function () {
        win.webContents.executeJavaScript(PROBE, true).then(function (attract) {
          return win.webContents.executeJavaScript(`(function () {
            CH.game.credits = Math.max(1, CH.game.credits);
            CH.game.startGame();
            return CH.audio.trackPlaying();
          })()`, true).then(function (gameplayTrack) {
            const final = Object.assign({}, attract, {
              demoMusicTrack: attract && attract.musicTrack,
              gameplayMusicTrack: gameplayTrack
            });
            const ok = !!(final && !final.error &&
                          final.badCheese && final.badCheese.length === 0 &&
                          final.badRewards && final.badRewards.length === 0 &&
                          final.demoMusicTrack === 'demo' &&
                          final.gameplayMusicTrack === 'gameplay');
            console.log('SMOKE ' + JSON.stringify({
              ok: ok,
              bootMs: waited,
              report: final,
              errors: errors.slice(0, 10)
            }));
            app.exit(ok ? 0 : 1);
          });
        });
      }, 15000);
    }).catch(function (e) {
      clearInterval(timer);
      console.log('SMOKE ' + JSON.stringify({ ok: false, error: String(e), errors: errors }));
      app.exit(1);
    });
  }, 300);
}

// One instance only -- a second launch focuses the window that already exists.
if (!app.requestSingleInstanceLock() && !SMOKE) {
  app.quit();
} else {
  let mainWindow = null;

  app.on('second-instance', function () {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(function () {
    serve();
    mainWindow = createWindow();
    if (SMOKE) smokeTest(mainWindow);

    app.on('activate', function () {          // macOS dock click
      if (BrowserWindow.getAllWindows().length === 0) mainWindow = createWindow();
    });
  });

  app.on('window-all-closed', function () {
    if (process.platform !== 'darwin') app.quit();
  });
}
