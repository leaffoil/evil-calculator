// Unit tests for the Web Audio sound system, using a recording fake context.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSoundSystem, RECIPES, MASTER_GAIN, MAX_VOICES, MIN_FREQ, MAX_FREQ,
  MIN_PITCH_GAP_CENTS, EVIL_SCALE, MUTE_STORAGE_KEY,
} from '../js/sound.js';

/** A recorded parameter with a mutable .value and the usual automation methods. */
function param(initial = 0, log = null) {
  return {
    value: initial,
    setValueAtTime(v) { this.value = v; if (log) log.push(['set', v]); },
    linearRampToValueAtTime(v) { this.value = v; if (log) log.push(['linear', v]); },
    exponentialRampToValueAtTime(v) { this.value = v; if (log) log.push(['exp', v]); },
  };
}

/** Fake AudioContext that records every node and every frequency used. */
function makeFakeContext() {
  const log = { oscillators: [], gains: [], buffers: [], sources: [], filters: [], freqs: [], starts: [], stops: [], connects: [] };
  class FakeAudioContext {
    constructor() { this.currentTime = 0; this.sampleRate = 44100; this.state = 'running'; this.destination = { id: 'dest' }; FakeAudioContext.instances.push(this); }
    createGain() { const n = { gain: param(1), connect: (d) => log.connects.push(['gain', d.id || 'node']) }; log.gains.push(n); return n; }
    createOscillator() {
      const n = {
        type: 'sine',
        frequency: param(440),
        detune: param(0),
        connect: () => {},
        start: (t) => log.starts.push(t),
        stop: (t) => log.stops.push(t),
      };
      // Record frequency assignments through a setter.
      let f = 440;
      Object.defineProperty(n, 'frequency', {
        get: () => ({
          get value() { return f; },
          set value(v) { f = v; log.freqs.push(v); },
          setValueAtTime(v) { f = v; log.freqs.push(v); },
          linearRampToValueAtTime(v) { f = v; log.freqs.push(v); },
        }),
        configurable: true,
      });
      n.detune = { value: 0 };
      log.oscillators.push(n);
      return n;
    }
    createBuffer(ch, len, rate) {
      const data = new Float32Array(len);
      const n = { length: len, sampleRate: rate, getChannelData: () => data };
      log.buffers.push(n);
      return n;
    }
    createBufferSource() {
      const n = { buffer: null, connect: () => {}, start: (t) => log.starts.push(t), stop: (t) => log.stops.push(t) };
      log.sources.push(n);
      return n;
    }
    createBiquadFilter() {
      let f = 0;
      const n = {
        type: '',
        get frequency() {
          return {
            get value() { return f; },
            set value(v) { f = v; log.freqs.push(v); },
          };
        },
        Q: { value: 1 },
        connect: () => {},
      };
      log.filters.push(n);
      return n;
    }
    resume() { this.state = 'running'; }
  }
  FakeAudioContext.instances = [];
  return { FakeAudioContext, log };
}

/** Deterministic random generator (LCG). */
function seeded(seed = 42) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function makeStorage(initial = null) {
  const data = new Map();
  if (initial !== null) data.set(MUTE_STORAGE_KEY, initial);
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    _data: data,
  };
}

describe('sound system', () => {
  test('master gain and limits are sane', () => {
    assert.ok(MASTER_GAIN > 0 && MASTER_GAIN <= 0.5);
    assert.equal(MAX_VOICES, 6);
    assert.equal(MIN_FREQ, 80);
    assert.equal(MAX_FREQ, 4000);
    assert.equal(MIN_PITCH_GAP_CENTS, 40);
  });

  test('every named sound plays without throwing', () => {
    const { FakeAudioContext, log } = makeFakeContext();
    const s = createSoundSystem({ AudioContext: FakeAudioContext, random: seeded() });
    for (const name of Object.keys(RECIPES)) {
      assert.equal(s.play(name), true, `${name} should play`);
    }
    assert.ok(log.oscillators.length + log.sources.length > 0);
    assert.ok(log.freqs.length > 0);
  });

  test('AudioContext is not created until the first play', () => {
    const { FakeAudioContext } = makeFakeContext();
    const s = createSoundSystem({ AudioContext: FakeAudioContext, random: seeded() });
    assert.equal(s.contextCreated, false);
    assert.equal(FakeAudioContext.instances.length, 0);
    s.play('tickNormal');
    assert.equal(s.contextCreated, true);
    assert.equal(FakeAudioContext.instances.length, 1);
  });

  test('voice cap drops the oldest voice', () => {
    const { FakeAudioContext, log } = makeFakeContext();
    const s = createSoundSystem({ AudioContext: FakeAudioContext, random: seeded() });
    for (let i = 0; i < 20; i++) s.play('tickNormal');
    assert.equal(s.voiceCount, MAX_VOICES, 'at most 6 live voices');
    assert.ok(log.stops.length >= 20, 'old voices were stopped');
  });

  test('missing AudioContext is handled silently', () => {
    const s = createSoundSystem({ AudioContext: undefined, random: seeded() });
    assert.doesNotThrow(() => s.play('tickNormal'));
    assert.equal(s.play('tickNormal'), false);
  });

  test('a throwing AudioContext is handled silently', () => {
    function Boom() { throw new Error('no audio device'); }
    const s = createSoundSystem({ AudioContext: Boom, random: seeded() });
    assert.doesNotThrow(() => s.play('tickNormal'));
    assert.equal(s.play('fake'), false);
  });

  test('mute stops all output and is persisted', () => {
    const { FakeAudioContext, log } = makeFakeContext();
    const storage = makeStorage();
    const s = createSoundSystem({ AudioContext: FakeAudioContext, random: seeded(), storage });
    assert.equal(s.muted, false);
    s.setMuted(true);
    assert.equal(s.muted, true);
    assert.equal(storage.getItem(MUTE_STORAGE_KEY), '1');
    assert.equal(s.play('dodgeTeleport'), false);
    assert.equal(log.oscillators.length, 0, 'no nodes created while muted');

    const s2 = createSoundSystem({ AudioContext: FakeAudioContext, random: seeded(), storage });
    assert.equal(s2.muted, true, 'mute survived a new instance / reload');
  });

  test('mute storage that throws is harmless', () => {
    const bad = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
    const { FakeAudioContext } = makeFakeContext();
    const s = createSoundSystem({ AudioContext: FakeAudioContext, random: seeded(), storage: bad });
    assert.equal(s.muted, false);
    assert.doesNotThrow(() => s.setMuted(true));
    assert.equal(s.muted, true);
    assert.doesNotThrow(() => s.play('tickNormal'));
  });

  test('two consecutive plays never use the same pitch and respect the minimum gap', () => {
    const { FakeAudioContext, log } = makeFakeContext();
    const s = createSoundSystem({ AudioContext: FakeAudioContext, random: seeded(7) });
    // Use the dodge recipe (scale-based) and read its frequency each time.
    const played = [];
    for (let i = 0; i < 30; i++) {
      const before = log.freqs.length;
      s.play('dodgeTeleport');
      played.push(log.freqs[before]);
    }
    for (let i = 1; i < played.length; i++) {
      const cents = 1200 * Math.log2(played[i] / played[i - 1]);
      assert.ok(Math.abs(cents) >= MIN_PITCH_GAP_CENTS - 0.01,
        `consecutive pitches too close at ${i}: ${cents.toFixed(1)} cents`);
    }
  });

  test('every frequency across 1000 plays stays inside the clamp range', () => {
    const { FakeAudioContext, log } = makeFakeContext();
    const s = createSoundSystem({ AudioContext: FakeAudioContext, random: seeded(123) });
    for (const name of Object.keys(RECIPES)) {
      for (let i = 0; i < 1000; i++) s.play(name);
    }
    assert.ok(log.freqs.length > 0);
    for (const f of log.freqs) {
      assert.ok(Number.isFinite(f), 'frequency is finite');
      assert.ok(f >= MIN_FREQ && f <= MAX_FREQ, `frequency ${f} out of range`);
    }
  });

  test('evil dodge pitches always land on the chosen scale notes', () => {
    const { FakeAudioContext, log } = makeFakeContext();
    const s = createSoundSystem({ AudioContext: FakeAudioContext, random: seeded(99) });
    const base = RECIPES.dodgeTeleport.freq;
    for (const name of ['dodgeTeleport', 'dodgeSwap', 'dodgeSeq', 'fake']) {
      const recipe = RECIPES[name];
      const b = recipe.kind === 'noise' ? (recipe.filter || recipe.freq) : recipe.freq;
      for (let i = 0; i < 40; i++) {
        const before = log.freqs.length;
        s.play(name);
        const f = log.freqs[before];
        // For sweeps the recorded frequency is the start value; for noise it's
        // the filter centre. Both are derived from the scale offset.
        const ratio = f / b;
        const cents = 1200 * Math.log2(ratio);
        const degree = EVIL_SCALE.some((d) => Math.abs(cents - d * 100) < 1);
        assert.ok(degree, `${name}: ${cents.toFixed(1)} cents not on scale`);
      }
    }
    assert.ok(base > 0);
  });

  test('higher digits give a higher base pitch (random offset disabled)', () => {
    const { FakeAudioContext, log } = makeFakeContext();
    // Fixed random returns 0.5 → continuous offset 0 for non-scale sounds.
    const s = createSoundSystem({ AudioContext: FakeAudioContext, random: () => 0.5 });
    const freqFor = (digit) => {
      const before = log.freqs.length;
      s.play('tickEvil', { keyDigit: String(digit) });
      return log.freqs[before];
    };
    const low = freqFor(0);
    const mid = freqFor(5);
    const high = freqFor(9);
    assert.ok(low < mid && mid < high, `${low} < ${mid} < ${high}`);
  });

  test('durations stay under about 400 ms', () => {
    const { FakeAudioContext, log } = makeFakeContext();
    const s = createSoundSystem({ AudioContext: FakeAudioContext, random: seeded(5) });
    for (let i = 0; i < 100; i++) s.play('enterEvil');
    for (const t of log.stops) assert.ok(t <= 0.4 + 1e-9, `voice too long: ${t}s`);
  });
});
