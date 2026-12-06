// Unit tests for the derived aggression bar.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  AGGRESSION_PER_DODGE,
  aggressionPercent,
  aggressionState,
} from '../js/aggression.js';

describe('aggression percent', () => {
  test('the counter is already a percentage', () => {
    assert.equal(aggressionPercent(0), 0);
    assert.equal(aggressionPercent(37), 37);
    assert.equal(aggressionPercent(100), 100);
  });

  test('clamps to 0–100', () => {
    assert.equal(aggressionPercent(-4), 0);
    assert.equal(aggressionPercent(1000), 100);
    assert.equal(aggressionPercent(Number.NaN), 0);
    assert.equal(aggressionPercent(undefined), 0);
  });
});

describe('aggression states', () => {
  const cases = [
    [0, 'calm', 'CALM'],
    [20, 'calm', 'CALM'],
    [21, 'suspicious', 'SUSPICIOUS'],
    [40, 'suspicious', 'SUSPICIOUS'],
    [41, 'alert', 'ALERT'],
    [70, 'alert', 'ALERT'],
    [71, 'hostile', 'HOSTILE'],
    [90, 'hostile', 'HOSTILE'],
    [91, 'furious', 'FURIOUS'],
    [100, 'furious', 'FURIOUS'],
  ];

  for (const [percent, key, label] of cases) {
    test(`${percent}% is ${label}`, () => {
      assert.equal(aggressionState(percent).key, key);
      assert.equal(aggressionState(percent).label, label);
    });
  }

  test('a full 20-dodge run reaches furious', () => {
    assert.equal(aggressionPercent(20 * AGGRESSION_PER_DODGE), 100);
    assert.equal(aggressionState(100).label, 'FURIOUS');
  });
});
