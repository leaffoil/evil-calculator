// Unit tests for pupil motion helpers.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  PUPIL_PROFILES,
  DEFAULT_PUPIL_PROFILE,
  clampPupil,
  easePupil,
  idleDelay,
  idleTarget,
} from '../js/pupil.js';

const STATES = ['calm', 'suspicious', 'alert', 'hostile', 'furious'];

describe('pupil profiles', () => {
  test('every aggression state has a profile', () => {
    for (const key of STATES) assert.ok(PUPIL_PROFILES[key], key);
    assert.equal(DEFAULT_PUPIL_PROFILE, PUPIL_PROFILES.calm);
  });

  test('tracking gets quicker and reaches further with aggression', () => {
    for (let i = 1; i < STATES.length; i++) {
      const lower = PUPIL_PROFILES[STATES[i - 1]];
      const higher = PUPIL_PROFILES[STATES[i]];
      assert.ok(higher.tau < lower.tau, `${STATES[i]} should ease faster`);
      assert.ok(higher.reach > lower.reach, `${STATES[i]} should reach further`);
    }
  });

  test('idle drift is always subtler than cursor tracking', () => {
    for (const key of STATES) {
      assert.ok(PUPIL_PROFILES[key].idleReach < PUPIL_PROFILES[key].reach, key);
    }
  });
});

describe('pupil bounds', () => {
  test('offsets inside the radius are unchanged', () => {
    assert.deepEqual(clampPupil(1, 2, 5), { x: 1, y: 2 });
  });

  test('offsets outside are pulled to the edge, keeping direction', () => {
    const c = clampPupil(30, 40, 5);
    assert.ok(Math.abs(Math.hypot(c.x, c.y) - 5) < 1e-9);
    assert.ok(Math.abs(c.x / c.y - 30 / 40) < 1e-9);
  });

  test('zero radius pins to the centre', () => {
    assert.deepEqual(clampPupil(4, -3, 0), { x: 0, y: 0 });
  });
});

describe('pupil easing', () => {
  test('moves toward the target without overshooting', () => {
    const next = easePupil({ x: 0, y: 0 }, { x: 10, y: -10 }, 100, 16);
    assert.ok(next.x > 0 && next.x < 10);
    assert.ok(next.y < 0 && next.y > -10);
  });

  test('is frame-rate independent', () => {
    const one = easePupil({ x: 0, y: 0 }, { x: 10, y: 0 }, 100, 32);
    const half = easePupil(
      easePupil({ x: 0, y: 0 }, { x: 10, y: 0 }, 100, 16),
      { x: 10, y: 0 },
      100,
      16,
    );
    assert.ok(Math.abs(one.x - half.x) < 1e-9);
  });

  test('a long frame still only approaches the target', () => {
    const next = easePupil({ x: 0, y: 0 }, { x: 10, y: 0 }, 100, 10000);
    assert.ok(next.x > 9.9 && next.x <= 10);
  });
});

describe('idle drift', () => {
  test('delay is randomized inside 1.2–3.0 s', () => {
    assert.ok(idleDelay(() => 0) >= 1200);
    assert.ok(idleDelay(() => 0.999999) < 3000);
    assert.notEqual(idleDelay(() => 0.1), idleDelay(() => 0.9));
  });

  test('target stays inside the idle radius and varies', () => {
    const radius = 2;
    const a = idleTarget(() => 0, radius);
    const b = idleTarget(() => 0.5, radius);
    for (const t of [a, b]) assert.ok(Math.hypot(t.x, t.y) <= radius + 1e-9);
    assert.notDeepEqual(a, b);
  });
});
