/* assets.js -- loads spritesheets, backdrops and sounds.
 *
 * Two paths, chosen automatically:
 *   http(s)  -> fetch the real files in assets/ (the source of truth)
 *   file://  -> read the same data out of window.CHAMP_BUNDLE, because Chrome
 *               blocks fetch() on local files
 *
 * Callers never care which path was used; they ask for a frame or a sound by
 * name and get it back.
 */
window.CH = window.CH || {};

CH.assets = (function () {
  'use strict';

  const BASE = 'assets/';
  const bundled = typeof window.CHAMP_BUNDLE === 'object' && window.CHAMP_BUNDLE;

  // Hand-supplied music that lives at the top of assets/, as opposed to the
  // generated WAV effects. Add a file here and it is loaded on boot.
  const MUSIC = {
    demo: 'demo-theme.mp3',
    gameplay: 'game-theme.mp3'
  };

  const images = {};        // path -> HTMLImageElement
  const sounds = {};        // name -> AudioBuffer
  const rawSounds = {};     // name -> ArrayBuffer (kept until decoded)
  let manifest = null;
  let audioManifest = null;
  let progress = { loaded: 0, total: 0, label: 'booting' };

  /** Real-file URLs carry the build version so a cached spritesheet can never
   *  be paired with a newer manifest. Bundled data URIs need no such help. */
  function url(rel) {
    if (bundled && bundled[rel]) return bundled[rel];
    const v = manifest && manifest.version;
    return BASE + rel + (v ? '?v=' + v : '');
  }

  function getJSON(rel) {
    if (bundled && bundled[rel]) return Promise.resolve(bundled[rel]);
    // Manifests are always read fresh; everything else is versioned off them.
    return fetch(BASE + rel, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('failed to load ' + rel + ' (' + r.status + ')');
      return r.json();
    });
  }

  /** Expected pixel size of a sheet, if the manifest declares one. */
  function expectedSize(rel) {
    if (!manifest || !manifest.sheets) return null;
    for (const k in manifest.sheets) {
      const sh = manifest.sheets[k];
      if (sh.image === rel) return [sh.w, sh.h];
    }
    return null;
  }

  /**
   * Load a sheet, then verify it is the one the manifest describes.
   *
   * The atlas repacks whenever frames are added, so pairing a cached PNG with a
   * newer manifest draws every sprite from the wrong coordinates -- tiles come
   * out as unrelated art rather than failing loudly. If the dimensions
   * disagree, refetch once past the cache instead of rendering garbage.
   */
  function loadImage(rel, retry) {
    return new Promise(function (resolve, reject) {
      const img = new Image();
      img.onload = function () {
        const want = expectedSize(rel);
        if (want && !retry &&
            (img.naturalWidth !== want[0] || img.naturalHeight !== want[1])) {
          console.warn('[champ] stale cached sheet ' + rel + ' (' +
                       img.naturalWidth + 'x' + img.naturalHeight + ', expected ' +
                       want[0] + 'x' + want[1] + ') -- refetching');
          resolve(loadImage(rel, true));
          return;
        }
        images[rel] = img;
        resolve(img);
      };
      img.onerror = function () { reject(new Error('failed to load image ' + rel)); };
      img.src = retry
        ? BASE + rel + '?reload=' + Date.now()
        : url(rel);
    });
  }

  function base64ToBuffer(dataUri) {
    const b64 = dataUri.slice(dataUri.indexOf(',') + 1);
    const bin = atob(b64);
    const buf = new ArrayBuffer(bin.length);
    const view = new Uint8Array(buf);
    for (let i = 0; i < bin.length; i++) view[i] = bin.charCodeAt(i);
    return buf;
  }

  function loadSoundBytes(name, rel) {
    if (bundled && bundled[rel]) {
      rawSounds[name] = base64ToBuffer(bundled[rel]);
      return Promise.resolve();
    }
    return fetch(url(rel))
      .then(function (r) { return r.arrayBuffer(); })
      .then(function (b) { rawSounds[name] = b; });
  }

  /** Decode every loaded sound into the given AudioContext. */
  function decodeAll(ctx) {
    const names = Object.keys(rawSounds);
    return Promise.all(names.map(function (n) {
      return new Promise(function (resolve) {
        const bytes = rawSounds[n];
        if (!bytes) return resolve();
        // decodeAudioData detaches the buffer, so hand it a copy.
        ctx.decodeAudioData(bytes.slice(0), function (buf) {
          sounds[n] = buf; resolve();
        }, function () { resolve(); });
      });
    }));
  }

  function load(onProgress) {
    const steps = [];
    let done = 0;
    function tick(label) {
      done++;
      progress = { loaded: done, total: progress.total, label: label };
      if (onProgress) onProgress(progress);
    }

    return getJSON('manifest.json').then(function (m) {
      manifest = m;
      return getJSON('audio/manifest.json');
    }).then(function (am) {
      audioManifest = am;

      const sheetPaths = Object.keys(manifest.sheets).map(function (k) {
        return manifest.sheets[k].image;
      });
      const bgPaths = manifest.backgrounds || [];
      const soundNames = Object.keys(audioManifest);
      progress.total = sheetPaths.length + bgPaths.length + soundNames.length;

      sheetPaths.forEach(function (p) {
        steps.push(loadImage(p).then(function () { tick('sprites'); }));
      });
      bgPaths.forEach(function (p) {
        steps.push(loadImage(p).then(function () { tick('backdrops'); }));
      });
      soundNames.forEach(function (n) {
        steps.push(loadSoundBytes(n, audioManifest[n].file)
          .then(function () { tick('audio'); })
          .catch(function () { tick('audio'); }));
      });
      Object.keys(MUSIC).forEach(function (key) {
        progress.total++;
        // Music is optional -- a missing file must not stop the game booting.
        steps.push(loadSoundBytes('music_' + key, MUSIC[key])
          .then(function () { tick('music'); })
          .catch(function () { tick('music'); }));
      });
      return Promise.all(steps);
    }).then(function () { return manifest; });
  }

  // --- lookup ---------------------------------------------------------------

  /** Resolve a frame name to {img, x, y, w, h}, searching every sheet. */
  const frameCache = {};
  function frame(name) {
    if (frameCache[name]) return frameCache[name];
    const sheets = manifest.sheets;
    for (const key in sheets) {
      const s = sheets[key];
      const f = s.frames[name];
      if (f) {
        const rec = { img: images[s.image], x: f.x, y: f.y, w: f.w, h: f.h };
        frameCache[name] = rec;
        return rec;
      }
    }
    return null;
  }

  function background(i) {
    const list = manifest.backgrounds || [];
    return images[list[i % list.length]] || null;
  }

  function anims(path) {
    const parts = path.split('.');
    let node = manifest.anims;
    for (let i = 0; i < parts.length; i++) {
      if (!node) return null;
      node = node[parts[i]];
    }
    return node;
  }

  function sound(name) { return sounds[name] || null; }
  function music(key) { return sounds['music_' + key] || null; }
  function tiles() { return manifest.tiles; }
  function props() { return manifest.props; }
  function fx() { return manifest.fx; }
  function meta() { return manifest; }
  function status() { return progress; }

  return { load, decodeAll, frame, background, anims, sound, music, MUSIC,
           tiles, props, fx, meta, status, bundled: !!bundled };
})();
