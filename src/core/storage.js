/* storage.js -- high-score persistence.
 *
 * localStorage throws in some file:// configurations, so every call is guarded
 * and falls back to an in-memory table that lasts the session.
 */
window.CH = window.CH || {};

CH.storage = (function () {
  'use strict';

  const KEY = 'champ.singing.dog.hiscores.v1';
  const AUDIO_KEY = 'champ.singing.dog.audio.v1';
  const NAME_KEY = 'champ.singing.dog.initials.v1';
  const DEFAULTS = [
    ['CHP', 12000], ['DOG', 9000], ['NOS', 7000], ['CHZ', 5000],
    ['GAS', 3500], ['SQL', 2000], ['NUT', 1000], ['AAA', 500]
  ];

  let memory = null;
  let memoryName = 'AAA';

  function available() {
    try {
      const k = '__champ_test__';
      window.localStorage.setItem(k, '1');
      window.localStorage.removeItem(k);
      return true;
    } catch (e) { return false; }
  }

  const useLS = available();

  function load() {
    if (memory) return memory;
    if (useLS) {
      try {
        const raw = window.localStorage.getItem(KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length) { memory = parsed; return memory; }
        }
      } catch (e) { /* fall through to defaults */ }
    }
    memory = DEFAULTS.map(function (e) { return [e[0], e[1]]; });
    return memory;
  }

  function save(table) {
    memory = table;
    if (!useLS) return false;
    try {
      window.localStorage.setItem(KEY, JSON.stringify(table));
      return true;
    } catch (e) { return false; }
  }

  function scores() { return load(); }
  function best() { return load()[0][1]; }

  /** Where a score would rank, or -1 if it does not make the table. */
  function rankOf(score) {
    const t = load();
    for (let i = 0; i < t.length; i++) if (score > t[i][1]) return i;
    return t.length < 8 ? t.length : -1;
  }

  function insert(initials, score) {
    saveInitials(initials);
    const t = load();
    const at = rankOf(score);
    if (at < 0) return -1;
    t.splice(at, 0, [initials, score]);
    while (t.length > 8) t.pop();
    save(t);
    return at;
  }

  function reset() {
    memory = null;
    save(DEFAULTS.map(function (e) { return [e[0], e[1]]; }));
  }

  /** Volume and mute survive between sessions, like a cabinet's back-panel dial. */
  function audioPrefs() {
    if (!useLS) return null;
    try {
      const raw = window.localStorage.getItem(AUDIO_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function saveAudioPrefs(prefs) {
    if (!useLS) return false;
    try {
      window.localStorage.setItem(AUDIO_KEY, JSON.stringify(prefs));
      return true;
    } catch (e) { return false; }
  }

  /** The initials used last time, so returning players do not retype them. */
  function lastInitials() {
    if (!useLS) return memoryName;
    try {
      return window.localStorage.getItem(NAME_KEY) || memoryName;
    } catch (e) { return memoryName; }
  }

  function saveInitials(str) {
    memoryName = str;
    if (!useLS) return false;
    try { window.localStorage.setItem(NAME_KEY, str); return true; }
    catch (e) { return false; }
  }

  return { scores, best, rankOf, insert, reset, audioPrefs, saveAudioPrefs,
           lastInitials, saveInitials, persistent: useLS };
})();
