// Unit tests for the hidden six-6s sequence detector.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createSequenceDetector, SECRET_WINDOW_MS } from '../js/secret.js';

const six = { type: 'digit', value: '6' };
const five = { type: 'digit', value: '5' };
const plus = { type: 'operator', value: '+' };

/** Make a detector with a controllable clock. */
function makeDetector(opts = {}) {
  const clock = { t: 1000 };
  const detector = createSequenceDetector({
    now: () => clock.t,
    ...opts,
  });
  return { detector, clock };
}

describe('secret sequence detector', () => {
  test('window constant is 2000 ms', () => {
    assert.equal(SECRET_WINDOW_MS, 2000);
  });

  test('six 6s trigger the sequence', () => {
    const { detector } = makeDetector();
    let fired = 0;
    for (let i = 0; i < 6; i++) if (detector.record(six)) fired++;
    assert.equal(fired, 1);
    assert.equal(detector.streak, 0, 'detector resets after firing');
  });

  test('five 6s do not trigger', () => {
    const { detector } = makeDetector();
    let fired = false;
    for (let i = 0; i < 5; i++) fired = detector.record(six) || fired;
    assert.equal(fired, false);
    assert.equal(detector.streak, 5);
  });

  test('a gap longer than the window resets the streak', () => {
    const { detector, clock } = makeDetector();
    for (let i = 0; i < 5; i++) detector.record(six);
    assert.equal(detector.streak, 5);
    clock.t += 2001; // just outside the window
    assert.equal(detector.record(six), false, 'old streak did not complete');
    assert.equal(detector.streak, 1, 'the press starts a fresh streak');
    // It now takes five more presses (six in the new streak) to fire.
    for (let i = 0; i < 4; i++) detector.record(six);
    assert.equal(detector.streak, 5);
    assert.equal(detector.record(six), true);
  });

  test('a gap exactly at the window is still allowed', () => {
    const { detector, clock } = makeDetector();
    for (let i = 0; i < 5; i++) detector.record(six);
    clock.t += 2000;
    assert.equal(detector.record(six), true);
  });

  test('another digit in between resets the streak', () => {
    const { detector } = makeDetector();
    for (let i = 0; i < 3; i++) detector.record(six);
    detector.record(five);
    assert.equal(detector.streak, 0);
    for (let i = 0; i < 5; i++) detector.record(six);
    assert.equal(detector.streak, 5);
    assert.equal(detector.record(six), true, 'six fresh presses fire again');
  });

  test('an operator in between resets the streak', () => {
    const { detector } = makeDetector();
    detector.record(six);
    detector.record(plus);
    for (let i = 0; i < 5; i++) detector.record(six);
    assert.equal(detector.streak, 5);
    assert.equal(detector.record(six), true);
  });

  test('can trigger repeatedly (toggle back and forth)', () => {
    const { detector } = makeDetector();
    for (let round = 0; round < 3; round++) {
      let fired = false;
      for (let i = 0; i < 6; i++) fired = detector.record(six) || fired;
      assert.equal(fired, true, `round ${round + 1} should fire`);
      assert.equal(detector.streak, 0);
    }
  });

  test('ignored (dodged) presses are not passed in and do not break the streak', () => {
    // main.js only calls record() for registered presses, so a dodged 6 is
    // simply never recorded. Verify that omitting a press keeps the streak.
    const { detector, clock } = makeDetector();
    for (let i = 0; i < 3; i++) {
      clock.t += 100;
      detector.record(six);
    }
    // A dodged attempt happens here (no record call) — clock still advances.
    clock.t += 100;
    for (let i = 0; i < 3; i++) {
      clock.t += 100;
      detector.record(six);
    }
    assert.equal(detector.streak, 0, 'fired on the sixth registered 6');
  });

  test('explicit reset clears the streak', () => {
    const { detector } = makeDetector();
    for (let i = 0; i < 4; i++) detector.record(six);
    detector.reset();
    assert.equal(detector.streak, 0);
    for (let i = 0; i < 5; i++) detector.record(six);
    assert.equal(detector.record(six), true);
  });

  test('custom count and window are respected', () => {
    const { detector, clock } = makeDetector({ key: '7', count: 3, windowMs: 500 });
    const seven = { type: 'digit', value: '7' };
    assert.equal(detector.record(six), false, 'wrong key resets');
    detector.record(seven);
    clock.t += 600;
    assert.equal(detector.record(seven), false, 'gap resets to a fresh streak of 1');
    assert.equal(detector.record(seven), false, 'streak of 2');
    assert.equal(detector.record(seven), true, 'third press completes a streak of 3');
  });
});
