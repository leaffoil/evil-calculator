// Unit tests for Evil Mode taunts
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  createTauntPicker,
  TAUNT_POOLS,
  MILESTONES,
  DEFAULT_TAUNT_CHANCE,
} from '../js/taunts.js';

/** Deterministic linear congruential generator for repeatable "random" picks. */
function seededRandom(seed = 1) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function always(value) {
  return () => value;
}

describe('taunt picker', () => {
  test('welcome returns a welcome line', () => {
    const picker = createTauntPicker({ random: always(0) });
    const line = picker.pick({ welcome: true });
    assert.equal(typeof line, 'string');
    assert.ok(TAUNT_POOLS.welcome.includes(line));
  });

  test('each dodge type uses its own pool', () => {
    for (const move of ['teleport', 'swap', 'dodgeSeq']) {
      const picker = createTauntPicker({
        random: always(0),
        chance: { dodge: 1, fake: 1 },
      });
      const line = picker.pick({ move });
      assert.equal(typeof line, 'string');
      assert.ok(TAUNT_POOLS[move].includes(line), `${move} line came from its pool`);
    }
  });

  test('fake uses the fake pool', () => {
    const picker = createTauntPicker({
      random: always(0),
      chance: { dodge: 1, fake: 1 },
    });
    const line = picker.pick({ move: 'fake' });
    assert.equal(typeof line, 'string');
    assert.ok(TAUNT_POOLS.fake.includes(line));
  });

  test('pity uses the pity pool even when dodge chance is zero', () => {
    const picker = createTauntPicker({
      random: always(0.99),
      chance: { dodge: 0, fake: 0 },
    });
    const line = picker.pick({ move: 'goThrough', pityTriggered: true });
    assert.equal(typeof line, 'string');
    assert.ok(TAUNT_POOLS.pity.includes(line));
  });

  test('plain dodges and fakes are chance-gated', () => {
    const picker = createTauntPicker({
      random: always(0.99),
      chance: { dodge: 0.5, fake: 0.5 },
    });
    assert.equal(picker.pick({ move: 'teleport' }), null);
    assert.equal(picker.pick({ move: 'swap' }), null);
    assert.equal(picker.pick({ move: 'dodgeSeq' }), null);
    assert.equal(picker.pick({ move: 'fake' }), null);
  });

  test('chance is configurable', () => {
    const never = createTauntPicker({
      random: always(0.99),
      chance: { dodge: 0.5, fake: 0.5 },
    });
    assert.equal(never.pick({ move: 'teleport' }), null);

    const alwaysOn = createTauntPicker({
      random: always(0.1),
      chance: { dodge: 0.5, fake: 0.5 },
    });
    assert.equal(typeof alwaysOn.pick({ move: 'teleport' }), 'string');
  });

  test('neutral and unknown inputs produce nothing', () => {
    const picker = createTauntPicker({
      random: always(0),
      chance: { dodge: 1, fake: 1 },
    });
    assert.equal(picker.pick(), null);
    assert.equal(picker.pick({}), null);
    assert.equal(picker.pick({ move: 'goThrough' }), null);
    assert.equal(picker.pick({ move: 'goThrough', pityTriggered: false }), null);
    assert.equal(picker.pick({ move: 'unknown' }), null);
    assert.equal(picker.pick({ move: 'clear' }), null);
  });

  test('never repeats the same line twice in a row', () => {
    const picker = createTauntPicker({
      random: seededRandom(7),
      chance: { dodge: 1, fake: 1 },
    });
    let previous = null;
    for (let i = 0; i < 200; i++) {
      const line = picker.pick({ move: 'teleport' });
      assert.equal(typeof line, 'string');
      assert.notEqual(line, previous, `repeated "${line}" at pick ${i}`);
      previous = line;
    }
  });

  test('milestones fire once each at 10, 25 and 50', () => {
    const picker = createTauntPicker({
      random: always(0.99),
      chance: { dodge: 0, fake: 0 },
    });

    const at10 = picker.pick({ move: 'teleport', chaosTotal: 10 });
    assert.ok(TAUNT_POOLS.milestone10.includes(at10));

    const at25 = picker.pick({ move: 'teleport', chaosTotal: 25 });
    assert.ok(TAUNT_POOLS.milestone25.includes(at25));

    const at50 = picker.pick({ move: 'teleport', chaosTotal: 50 });
    assert.ok(TAUNT_POOLS.milestone50.includes(at50));

    // Same totals again: the milestones are spent and dodge chance is zero.
    assert.equal(picker.pick({ move: 'teleport', chaosTotal: 10 }), null);
    assert.equal(picker.pick({ move: 'teleport', chaosTotal: 25 }), null);
    assert.equal(picker.pick({ move: 'teleport', chaosTotal: 50 }), null);
  });

  test('reset lets the milestones fire again', () => {
    const picker = createTauntPicker({
      random: always(0.99),
      chance: { dodge: 0, fake: 0 },
    });
    for (const milestone of MILESTONES) {
      assert.ok(TAUNT_POOLS[`milestone${milestone}`].includes(
        picker.pick({ move: 'teleport', chaosTotal: milestone }),
      ));
    }
    for (const milestone of MILESTONES) {
      assert.equal(picker.pick({ move: 'teleport', chaosTotal: milestone }), null);
    }

    picker.reset();
    for (const milestone of MILESTONES) {
      assert.ok(TAUNT_POOLS[`milestone${milestone}`].includes(
        picker.pick({ move: 'teleport', chaosTotal: milestone }),
      ));
    }
  });

  test('milestone beats the normal dodge line', () => {
    const picker = createTauntPicker({
      random: always(0),
      chance: { dodge: 1, fake: 1 },
    });
    const line = picker.pick({ move: 'teleport', chaosTotal: 10 });
    assert.ok(TAUNT_POOLS.milestone10.includes(line));
    assert.ok(!TAUNT_POOLS.teleport.includes(line));
  });

  test('a milestone at 25 does not replay the 10 line', () => {
    const picker = createTauntPicker({
      random: always(0),
      chance: { dodge: 0, fake: 0 },
    });
    assert.ok(TAUNT_POOLS.milestone10.includes(
      picker.pick({ move: 'teleport', chaosTotal: 10 }),
    ));
    const at25 = picker.pick({ move: 'teleport', chaosTotal: 25 });
    assert.ok(TAUNT_POOLS.milestone25.includes(at25));
    assert.ok(!TAUNT_POOLS.milestone10.includes(at25));
  });

  test('seeded random produces deterministic output', () => {
    const run = () => {
      const picker = createTauntPicker({
        random: seededRandom(42),
        chance: { dodge: 1, fake: 1 },
      });
      return [
        picker.pick({ welcome: true }),
        picker.pick({ move: 'teleport' }),
        picker.pick({ move: 'swap' }),
        picker.pick({ move: 'dodgeSeq' }),
        picker.pick({ move: 'fake' }),
        picker.pick({ move: 'goThrough', pityTriggered: true }),
        picker.pick({ move: 'teleport', chaosTotal: 10 }),
      ];
    };
    assert.deepEqual(run(), run());
  });

  test('every pool has at least ten distinct lines', () => {
    for (const [name, pool] of Object.entries(TAUNT_POOLS)) {
      assert.ok(pool.length >= 10, `${name} has only ${pool.length} lines`);
      assert.equal(new Set(pool).size, pool.length, `${name} has duplicate lines`);
    }
  });

  test('default chance is occasional, not constant', () => {
    assert.ok(DEFAULT_TAUNT_CHANCE.dodge > 0 && DEFAULT_TAUNT_CHANCE.dodge < 1);
    assert.ok(DEFAULT_TAUNT_CHANCE.fake > 0 && DEFAULT_TAUNT_CHANCE.fake < 1);
  });

  test('milestone list is exactly 10, 25 and 50', () => {
    assert.deepEqual(MILESTONES, [10, 25, 50]);
  });
});
