/* preload.js -- the only bridge between the shell and the game.
 *
 * Nothing privileged is exposed. The game just needs to know it is running in
 * the desktop app rather than a browser tab, so it can say "Ctrl+Q to quit"
 * instead of "close the tab" and skip the enable-sound prompt.
 */
'use strict';

const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('CHAMP_NATIVE', {
  platform: process.platform,
  // Autoplay is turned off in main.js, so the game may start its own audio.
  autoplay: true,
  quitKeys: process.platform === 'darwin' ? 'CMD+Q' : 'CTRL+Q  or  ALT+F4'
});

// Append the desktop-only keys to the controls line under the screen.
window.addEventListener('DOMContentLoaded', function () {
  const hint = document.getElementById('hint');
  if (hint) {
    hint.insertAdjacentHTML('beforeend',
      ' · F11 fullscreen · ' +
      (process.platform === 'darwin' ? 'CMD+Q' : 'CTRL+Q') + ' quit');
  }
});
