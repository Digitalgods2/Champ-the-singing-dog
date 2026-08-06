/* audio.js -- sound effect playback plus streamed and sequenced music.
 *
 * Sound effects are decoded WAV files (see tools/gen_audio.py). The supplied
 * demo and gameplay themes are decoded MP3s; generated chip themes remain as
 * a fallback if one of those files cannot be loaded.
 *
 * Browsers require a user gesture before audio starts, so everything is
 * created lazily on the first unlock() call.
 */
window.CH = window.CH || {};

CH.audio = (function () {
  'use strict';

  let ctx = null;
  let master = null;
  let sfxGain = null;
  let musicGain = null;
  let ready = false;
  let muted = false;
  let volume = 0.7;
  let mp3Src = null;         // AudioBufferSourceNode for a decoded music file
  let mp3Key = null;
  let mp3Gain = null;
  const playing = {};        // name -> last start time, for rate-limiting

  // --- music ---------------------------------------------------------------
  let music = null;          // active track descriptor
  let musicTimer = null;
  let step = 0;
  let nextNoteTime = 0;

  const SCALE = [0, 2, 4, 5, 7, 9, 11];

  function hz(n) { return 440 * Math.pow(2, (n - 69) / 12); }

  /* Each track is a set of parallel patterns. Notes are MIDI numbers, null is
   * a rest. Kept short and modal so they loop without fatigue. */
  const TRACKS = {
    stage: {
      bpm: 132, len: 16,
      lead: [72, null, 76, 79, null, 76, 72, null, 74, null, 77, 81, null, 77, 74, null],
      bass: [48, 48, 55, 48, 50, 50, 57, 50, 48, 48, 55, 48, 53, 53, 55, 55],
      wave: 'square', leadVol: 0.16, bassVol: 0.2
    },
    factory: {
      bpm: 148, len: 16,
      lead: [69, 69, null, 72, 71, null, 69, 67, 69, null, 74, null, 72, null, 67, null],
      bass: [45, 45, 52, 45, 43, 43, 50, 43, 45, 45, 52, 45, 47, 47, 54, 54],
      wave: 'sawtooth', leadVol: 0.13, bassVol: 0.22
    },
    boss: {
      bpm: 160, len: 16,
      lead: [60, 63, 66, 63, 60, 63, 68, 66, 60, 63, 66, 63, 65, 63, 61, 59],
      bass: [36, 36, 39, 36, 36, 36, 42, 39, 36, 36, 39, 36, 38, 38, 36, 34],
      wave: 'sawtooth', leadVol: 0.15, bassVol: 0.26
    },
    title: {
      bpm: 112, len: 16,
      lead: [76, null, 79, null, 83, null, 79, null, 81, null, 84, null, 88, null, 84, null],
      bass: [52, 52, 59, 52, 57, 57, 64, 57, 52, 52, 59, 52, 55, 55, 62, 55],
      wave: 'triangle', leadVol: 0.15, bassVol: 0.18
    }
  };

  /** Pull back the volume/mute the player last chose. */
  (function restorePrefs() {
    const p = CH.storage && CH.storage.audioPrefs && CH.storage.audioPrefs();
    if (p) {
      if (typeof p.volume === 'number') volume = CH.util.clamp(p.volume, 0, 1);
      if (typeof p.muted === 'boolean') muted = p.muted;
    }
  })();

  function persist() {
    if (CH.storage && CH.storage.saveAudioPrefs) {
      CH.storage.saveAudioPrefs({ volume: volume, muted: muted });
    }
  }

  function unlock() {
    if (ready) {
      if (ctx.state === 'suspended') ctx.resume();
      return Promise.resolve(ctx);
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return Promise.resolve(null);
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : volume;
    master.connect(ctx.destination);
    sfxGain = ctx.createGain(); sfxGain.gain.value = 1.0; sfxGain.connect(master);
    musicGain = ctx.createGain(); musicGain.gain.value = 0.55; musicGain.connect(master);
    ready = true;
    return CH.assets.decodeAll(ctx).then(function () { return ctx; });
  }

  function applyVolume() {
    if (master) master.gain.value = muted ? 0 : volume;
  }

  function setVolume(v) { volume = CH.util.clamp(v, 0, 1); applyVolume(); persist(); }
  function getVolume() { return volume; }
  function toggleMute() { muted = !muted; applyVolume(); persist(); return muted; }
  function setMuted(m) { muted = !!m; applyVolume(); persist(); }
  function isMuted() { return muted; }

  /**
   * Fire a one-shot sound effect.
   * `throttle` (seconds) stops rapid repeats stacking into a buzz -- footsteps
   * and squirrel chatter both rely on it.
   */
  function play(name, opts) {
    if (!ready || muted) return null;
    opts = opts || {};
    const now = ctx.currentTime;
    const throttle = opts.throttle || 0;
    if (throttle && playing[name] && now - playing[name] < throttle) return null;
    const buf = CH.assets.sound(name);
    if (!buf) return null;
    playing[name] = now;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = opts.rate || 1;
    const g = ctx.createGain();
    g.gain.value = opts.volume === undefined ? 1 : opts.volume;
    src.connect(g); g.connect(sfxGain);
    src.start(now + (opts.delay || 0));
    return src;
  }

  // --- music sequencer -----------------------------------------------------

  function blip(freq, time, dur, wave, vol, detune) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = wave;
    o.frequency.value = freq;
    if (detune) o.detune.value = detune;
    g.gain.setValueAtTime(0, time);
    g.gain.linearRampToValueAtTime(vol, time + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    o.connect(g); g.connect(musicGain);
    o.start(time);
    o.stop(time + dur + 0.02);
  }

  function scheduler() {
    if (!music || !ready) return;
    const spb = 60 / (music.bpm * music.rate) / 2;   // eighth notes
    while (nextNoteTime < ctx.currentTime + 0.15) {
      const i = step % music.track.len;
      const lead = music.track.lead[i];
      const bass = music.track.bass[i];
      if (lead !== null && lead !== undefined) {
        blip(hz(lead), nextNoteTime, spb * 0.9, music.track.wave,
             music.track.leadVol, 0);
        blip(hz(lead), nextNoteTime, spb * 0.9, music.track.wave,
             music.track.leadVol * 0.4, 8);
      }
      if (bass !== null && bass !== undefined) {
        blip(hz(bass), nextNoteTime, spb * 1.5, 'triangle', music.track.bassVol, 0);
      }
      // hat on the offbeat, from a tiny noise burst
      if (i % 2 === 1) noiseHit(nextNoteTime, 0.03, 0.05);
      nextNoteTime += spb;
      step++;
    }
  }

  function noiseHit(time, dur, vol) {
    const n = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 6000;
    const g = ctx.createGain(); g.gain.value = vol;
    src.connect(hp); hp.connect(g); g.connect(musicGain);
    src.start(time);
  }

  function playMusic(name, rate) {
    if (!ready) return;
    const track = TRACKS[name];
    if (!track) return;
    stopTrack();
    if (music && music.name === name) { music.rate = rate || 1; return; }
    stopSequencer();
    music = { name: name, track: track, bpm: track.bpm, rate: rate || 1 };
    step = 0;
    nextNoteTime = ctx.currentTime + 0.05;
    musicTimer = setInterval(scheduler, 40);
  }

  function setMusicRate(rate) { if (music) music.rate = rate; }

  function stopSequencer() {
    if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
    music = null;
  }

  /** Stop whichever kind of music is active. Sound effects are unaffected. */
  function stopMusic() {
    stopSequencer();
    stopTrack();
  }

  /**
   * Play a decoded music file (as opposed to the sequenced chip themes).
   * Used for the demo and gameplay tracks. Loops by default and replaces any
   * current sequenced or decoded track.
   */
  function playTrack(key, opts) {
    if (!ready) return false;
    opts = opts || {};
    if (mp3Key === key && mp3Src) return true;        // already running
    stopTrack();
    const buf = CH.assets.music(key);
    if (!buf) return false;
    stopSequencer();                                   // silence the chip fallback
    mp3Src = ctx.createBufferSource();
    mp3Src.buffer = buf;
    mp3Src.loop = opts.loop !== false;
    mp3Gain = ctx.createGain();
    mp3Gain.gain.value = opts.volume === undefined ? 0.75 : opts.volume;
    mp3Src.connect(mp3Gain);
    mp3Gain.connect(musicGain);
    mp3Src.start(0, opts.offset || 0);
    mp3Key = key;
    return true;
  }

  function stopTrack() {
    if (mp3Src) {
      try { mp3Src.stop(); } catch (e) { /* already ended */ }
      try { mp3Src.disconnect(); } catch (e) { /* noop */ }
    }
    mp3Src = null;
    mp3Gain = null;
    mp3Key = null;
  }

  function trackPlaying() { return mp3Key; }

  function isReady() { return ready; }

  /** 'running' | 'suspended' | 'closed' | 'none'. A context can exist and still
   *  be suspended by the autoplay policy, which sounds exactly like a bug. */
  function contextState() { return ctx ? ctx.state : 'none'; }
  function resume() { if (ctx && ctx.state === 'suspended') return ctx.resume(); }

  return { unlock, play, playMusic, stopMusic, setMusicRate, playTrack,
           stopTrack, trackPlaying, setVolume, getVolume, toggleMute,
           setMuted, isMuted, isReady, contextState, resume };
})();
