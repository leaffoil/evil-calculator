/**
 * Sound effects — generated entirely with the Web Audio API.
 *
 * No audio files, no dependencies, no DOM. All synthesis settings live in the
 * RECIPES table below so they are easy to tune by ear. The engine is separate
 * from the event-to-sound mapping (which lives in main.js).
 *
 * The module is safe in browsers without Web Audio: every audio operation is
 * wrapped, and a failure turns sound into a silent no-op.
 */

// ---- Tunable constants (volume, pitch, timing) ----

/** Master output gain. */
export const MASTER_GAIN = 0.2;

/** Maximum number of simultaneously active voices; the oldest is dropped. */
export const MAX_VOICES = 6;

/** Safe frequency limits — every final frequency is clamped to [80, 4000] Hz. */
export const MIN_FREQ = 80;
export const MAX_FREQ = 4000;

/** Minimum pitch gap, in cents, between consecutive plays of the same sound. */
export const MIN_PITCH_GAP_CENTS = 40;

/** How many times to re-roll a too-close pitch offset before nudging it. */
export const MAX_PITCH_RETRIES = 4;

/** Minor pentatonic scale in semitones, used for Evil dodges and fake-outs. */
export const EVIL_SCALE = [0, 3, 5, 7, 10, 12];

/** Storage key for the saved mute setting. */
export const MUTE_STORAGE_KEY = 'evil-calculator:muted';

/**
 * Synthesis recipes. Each entry:
 *   kind          'tone' | 'noise' | 'sweep' | 'chord' | 'buzz'
 *   freq          base frequency in Hz (or an array for chords)
 *   dur           nominal duration in seconds
 *   gain          per-voice gain before the master gain
 *   wave          oscillator waveform
 *   endFreq       (sweep) destination frequency
 *   filter        (noise) band-pass centre frequency
 *   q             (noise) filter Q
 *   cents         +/- random pitch offset range in cents
 *   semitones     +/- random offset range in semitones (Evil sounds)
 *   scale         use EVIL_SCALE instead of a continuous range
 *   durJitter     fractional duration variation (e.g. 0.1 = +/-10%)
 *   detuneJitter  small random detune/detail amount in cents
 *   notes         (chord) extra semitone offsets from base
 */
export const RECIPES = {
  // Normal Mode: a very soft, short, clean tick.
  tickNormal: {
    kind: 'tone', freq: 880, dur: 0.035, gain: 0.16, wave: 'sine',
    cents: 30, durJitter: 0.1,
  },
  // Evil Mode: a dry, grittier tick.
  tickEvil: {
    kind: 'tone', freq: 620, dur: 0.045, gain: 0.18, wave: 'triangle',
    cents: 60, durJitter: 0.1, detuneJitter: 6,
  },
  // Dodges — three distinct mischievous whooshes.
  dodgeTeleport: {
    kind: 'sweep', freq: 520, endFreq: 1250, dur: 0.16, gain: 0.22, wave: 'sine',
    semitones: 3, scale: true, durJitter: 0.1, detuneJitter: 8,
  },
  dodgeSwap: {
    kind: 'sweep', freq: 700, endFreq: 420, dur: 0.15, gain: 0.2, wave: 'triangle',
    semitones: 4, scale: true, durJitter: 0.1, detuneJitter: 8,
  },
  dodgeSeq: {
    kind: 'noise', freq: 900, filter: 1700, q: 4, dur: 0.22, gain: 0.18,
    semitones: 2, scale: true, durJitter: 0.1, detuneJitter: 12,
  },
  // Fake-out: a sly descending slide.
  fake: {
    kind: 'sweep', freq: 760, endFreq: 330, dur: 0.24, gain: 0.2, wave: 'sine',
    semitones: 3, scale: true, durJitter: 0.1, detuneJitter: 6,
  },
  // Pity rule: a small relief/confirmation sound.
  pity: {
    kind: 'tone', freq: 1040, dur: 0.12, gain: 0.18, wave: 'sine',
    cents: 80, durJitter: 0.1,
  },
  // Mode transitions.
  enterEvil: {
    kind: 'sweep', freq: 180, endFreq: 720, dur: 0.34, gain: 0.22, wave: 'sawtooth',
    semitones: 2, scale: true, durJitter: 0.1, detuneJitter: 10,
  },
  leaveEvil: {
    kind: 'chord', freq: 880, notes: [0, 4, 7], dur: 0.32, gain: 0.12, wave: 'sine',
    cents: 50, durJitter: 0.1,
  },
  // Error buzz (e.g. divide by zero).
  error: {
    kind: 'buzz', freq: 120, dur: 0.22, gain: 0.2, wave: 'square',
    cents: 60, durJitter: 0.1, detuneJitter: 10,
  },
};

/** Per-sound remember-the-last-pitch state lives inside createSoundSystem. */

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
const centsToRatio = (cents) => Math.pow(2, cents / 1200);
const semitonesToRatio = (semitones) => Math.pow(2, semitones / 12);

/** Read a boolean from storage without ever throwing. */
function readMuted(storage) {
  try {
    return storage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch (e) {
    return false;
  }
}

/** Persist a boolean without ever throwing. */
function writeMuted(storage, muted) {
  try {
    storage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
  } catch (e) {
    /* stored preference is best-effort only */
  }
}

/**
 * Create the sound system.
 *
 * @param {object} [opts]
 * @param {function} [opts.AudioContext] injectable audio context factory
 * @param {function} [opts.random] injectable RNG (defaults to Math.random)
 * @param {object} [opts.storage] injectable localStorage-like object
 */
export function createSoundSystem({
  AudioContext: AudioContextFactory = typeof globalThis !== 'undefined' && globalThis.AudioContext ? globalThis.AudioContext : undefined,
  random = Math.random,
  storage,
} = {}) {
  const store = storage || (() => {
    try {
      if (typeof localStorage !== 'undefined') return localStorage;
    } catch (e) { /* localStorage may throw on access */ }
    return { getItem() { return null; }, setItem() {} };
  })();

  let muted = readMuted(store);
  let ctx = null;
  let master = null;
  let contextFailed = false;
  const voices = [];
  const lastOffsets = new Map();

  /** Lazily create the AudioContext, resuming it if the browser suspended it. */
  function ensureContext() {
    if (contextFailed) return null;
    if (ctx) {
      try {
        if (ctx.state === 'suspended' && typeof ctx.resume === 'function') ctx.resume();
      } catch (e) { /* ignore */ }
      return ctx;
    }
    try {
      if (typeof AudioContextFactory !== 'function') {
        contextFailed = true;
        return null;
      }
      ctx = new AudioContextFactory();
      master = ctx.createGain();
      master.gain.value = MASTER_GAIN;
      if (master.connect) master.connect(ctx.destination);
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') ctx.resume();
      return ctx;
    } catch (e) {
      contextFailed = true;
      ctx = null;
      master = null;
      return null;
    }
  }

  /** Pick a pitch offset (in cents) that differs from the last one for this sound. */
  function pickOffset(name, recipe, options) {
    const range = recipe.cents || 0;
    const semitoneRange = recipe.semitones || 0;
    const previous = lastOffsets.get(name);

    if (recipe.scale) {
      // Snap to notes of a musical scale. Treat each scale degree as 100 cents.
      const degrees = EVIL_SCALE;
      let chosen = null;
      for (let attempt = 0; attempt < MAX_PITCH_RETRIES; attempt++) {
        const idx = Math.floor(random() * degrees.length);
        const candidate = degrees[idx] * 100;
        if (previous === undefined || Math.abs(candidate - previous) >= MIN_PITCH_GAP_CENTS) {
          chosen = candidate;
          break;
        }
      }
      if (chosen === null) {
        // Nudge away from the previous value instead of looping forever.
        const idx = Math.floor(random() * degrees.length);
        chosen = degrees[idx] * 100 + MIN_PITCH_GAP_CENTS;
      }
      lastOffsets.set(name, chosen);
      return chosen;
    }

    const maxCents = semitoneRange ? semitoneRange * 100 : range;
    if (maxCents <= 0) return 0;
    let offset = 0;
    for (let attempt = 0; attempt < MAX_PITCH_RETRIES; attempt++) {
      const raw = (random() * 2 - 1) * maxCents;
      if (previous === undefined || Math.abs(raw - previous) >= MIN_PITCH_GAP_CENTS) {
        offset = raw;
        break;
      }
      offset = raw;
    }
    if (previous !== undefined && Math.abs(offset - previous) < MIN_PITCH_GAP_CENTS) {
      offset = previous + (offset >= previous ? MIN_PITCH_GAP_CENTS : -MIN_PITCH_GAP_CENTS);
    }
    lastOffsets.set(name, offset);
    return offset;
  }

  /** Build a short gain envelope on a gain node. */
  function envelope(gainNode, when, duration, peak) {
    try {
      gainNode.gain.setValueAtTime(0.0001, when);
      gainNode.gain.linearRampToValueAtTime(peak, when + Math.min(0.012, duration / 4));
      gainNode.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    } catch (e) {
      // Some fake contexts in tests only expose .value; that is fine.
      try { gainNode.gain.value = peak; } catch (e2) { /* ignore */ }
    }
  }

  /** Track a voice and drop the oldest one when the cap is exceeded. */
  function trackVoice(voice, now) {
    voices.push(voice);
    while (voices.length > MAX_VOICES) {
      const old = voices.shift();
      try { if (old.stop) old.stop(now); } catch (e) { /* already stopped */ }
    }
  }

  /**
   * Play a named sound.
   *
   * @param {string} name key in RECIPES
   * @param {{ keyDigit?: string }} [options]
   */
  function play(name, options = {}) {
    if (muted) return false;
    const recipe = RECIPES[name];
    if (!recipe) return false;

    const audio = ensureContext();
    if (!audio) return false;

    try {
      const now = typeof audio.currentTime === 'number' ? audio.currentTime : 0;
      const jitter = recipe.durJitter || 0;
      const duration = clamp(recipe.dur * (1 + (random() * 2 - 1) * jitter), 0.01, 0.4);
      const offsetCents = pickOffset(name, recipe, options);
      const when = now;

      // Key-aware base pitch: digits 0-9 spread over about 3 semitones.
      let keyCents = 0;
      if (options.keyDigit !== undefined && /^[0-9]$/.test(String(options.keyDigit))) {
        keyCents = (Number(options.keyDigit) / 9) * 300;
      }

      const detune = (random() * 2 - 1) * (recipe.detuneJitter || 0);
      const base = clamp(recipe.freq * centsToRatio(offsetCents + keyCents), MIN_FREQ, MAX_FREQ);
      const stopAt = when + duration;

      if (recipe.kind === 'noise') {
        // A short band-passed noise buffer.
        const length = Math.max(1, Math.floor(audio.sampleRate * duration));
        const buffer = audio.createBuffer(1, length, audio.sampleRate);
        const data = buffer.getChannelData ? buffer.getChannelData(0) : null;
        if (data) {
          for (let i = 0; i < data.length; i++) data[i] = random() * 2 - 1;
        }
        const source = audio.createBufferSource();
        source.buffer = buffer;
        const filter = audio.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = clamp((recipe.filter || recipe.freq) * centsToRatio(offsetCents), MIN_FREQ, MAX_FREQ);
        if (recipe.q) filter.Q.value = recipe.q;
        const gain = audio.createGain();
        envelope(gain, when, duration, recipe.gain);
        source.connect(filter);
        filter.connect(gain);
        if (master) gain.connect(master);
        source.start(when);
        source.stop(stopAt);
        trackVoice(source, now);
      } else {
        // One or more oscillators (chords use `notes`).
        const notes = recipe.kind === 'chord' ? [0, ...(recipe.notes || [])] : [0];
        for (const semitone of notes) {
          const osc = audio.createOscillator();
          osc.type = recipe.wave || 'sine';
          let freq = base * semitonesToRatio(semitone);
          if (recipe.kind === 'sweep') {
            const end = clamp(recipe.endFreq * centsToRatio(offsetCents), MIN_FREQ, MAX_FREQ);
            try {
              osc.frequency.setValueAtTime(freq, when);
              osc.frequency.linearRampToValueAtTime(end, stopAt);
            } catch (e) {
              freq = end;
              osc.frequency.value = freq;
            }
          } else {
            osc.frequency.value = clamp(freq, MIN_FREQ, MAX_FREQ);
          }
          if (detune && osc.detune) osc.detune.value = detune;
          const gain = audio.createGain();
          envelope(gain, when, duration, recipe.gain);
          osc.connect(gain);
          if (master) gain.connect(master);
          osc.start(when);
          osc.stop(stopAt);
          trackVoice(osc, now);
        }
      }
      return true;
    } catch (e) {
      // Web Audio missing or throwing: sound silently does nothing.
      return false;
    }
  }

  /** Set the mute flag, persisting it. */
  function setMuted(value) {
    muted = !!value;
    writeMuted(store, muted);
    return muted;
  }

  return {
    play,
    setMuted,
    get muted() { return muted; },
    get voiceCount() { return voices.length; },
    get contextCreated() { return ctx !== null; },
  };
}
