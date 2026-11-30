// Unit tests for Evil Mode
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createEvilModule } from '../js/evil.js';
import { DEFAULT_LAYOUT, findEmptyCell, validateLayout, isValidCell } from '../js/layout.js';

/** 19-button Map with digit-0 single-width (one empty cell at row 5, col 2). */
function makeLayoutMap() {
  const plain = { ...DEFAULT_LAYOUT };
  for (const [id, cell] of Object.entries(plain)) {
    plain[id] = { row: cell.row, col: cell.col }; // drop span
  }
  return new Map(Object.entries(plain));
}

function assertValidLayout(layout) {
  const cells = new Set();
  for (const [id, cell] of layout.entries()) {
    if (!isValidCell(cell)) throw new Error(`Cell out of bounds: ${id} at ${cell.row}:${cell.col}`);
    const key = `${cell.row}:${cell.col}`;
    if (cells.has(key)) throw new Error(`Duplicate cell: ${key}`);
    cells.add(key);
  }
  if (layout.size !== 19) throw new Error(`Expected 19 buttons, got ${layout.size}`);
  if (cells.size !== 19) throw new Error(`Expected 19 unique cells, got ${cells.size}`);
}

// ---- Layout helpers ----

describe('layout helpers', () => {
  test('DEFAULT_LAYOUT has 19 buttons and digit-0 spans two columns', () => {
    assert.equal(Object.keys(DEFAULT_LAYOUT).length, 19);
    assert.equal(DEFAULT_LAYOUT['digit-0'].span, 2);
  });

  test('single-width layout has exactly one empty cell', () => {
    const layout = makeLayoutMap();
    assert.deepEqual(findEmptyCell(Object.fromEntries(layout)), { row: 5, col: 2 });
    assert.equal(validateLayout(Object.fromEntries(layout)), true);
  });

  test('validateLayout rejects duplicate cells', () => {
    const bad = new Map([['a', {row:1,col:1}], ['b', {row:1,col:1}]]);
    assert.throws(() => validateLayout(Object.fromEntries(bad)));
  });

  test('validateLayout rejects out-of-bounds', () => {
    assert.throws(() => validateLayout({ a: {row:6,col:1} }));
  });

  test('validateLayout rejects wrong button count', () => {
    assert.throws(() => validateLayout({ a: {row:1,col:1} }));
  });
});

// ---- Evil module ----

describe('evil module', () => {
  test('default weights sum to 1', () => {
    const evil = createEvilModule();
    const total = Object.values(evil.weights).reduce((s, w) => s + w, 0);
    assert.equal(total, 1);
  });

  test('teleport roll works with seeded random', () => {
    const evil = createEvilModule({}, () => 0.1); // teleport bucket
    const result = evil.roll(makeLayoutMap(), 'clear');
    assert.equal(result.move, 'teleport');
    assert.equal(result.registers, false);
    assertValidLayout(result.layout);
    assert.deepEqual(result.layout.get('clear'), { row: 5, col: 2 });
  });

  test('swap roll works with seeded random', () => {
    const evil = createEvilModule({}, () => 0.65); // swap bucket
    const result = evil.roll(makeLayoutMap(), 'clear');
    assert.equal(result.move, 'swap');
    assert.equal(result.registers, false);
    assertValidLayout(result.layout);
  });

  test('dodgeSeq roll works with seeded random', () => {
    const evil = createEvilModule({}, () => 0.85); // dodgeSeq bucket
    const result = evil.roll(makeLayoutMap(), 'clear');
    assert.equal(result.move, 'dodgeSeq');
    assert.equal(result.registers, false);
    assertValidLayout(result.layout);
    assert.ok(result.moves.length >= 2 && result.moves.length <= 3);
  });

  test('fake roll works with seeded random', () => {
    const evil = createEvilModule({}, () => 0.95); // fake bucket
    const layout = makeLayoutMap();
    const result = evil.roll(layout, 'clear');
    assert.equal(result.move, 'fake');
    assert.equal(result.registers, true);
    assert.deepEqual(result.layout.get('clear'), layout.get('clear'));
  });

  test('layout always valid after multiple rolls', () => {
    const evil = createEvilModule({}, () => 0.5); // always teleport
    let layout = makeLayoutMap();
    for (let i = 0; i < 20; i++) {
      const result = evil.roll(layout, 'clear');
      layout = result.layout;
      assertValidLayout(layout);
      assert.ok(isValidCell(findEmptyCell(Object.fromEntries(layout))));
    }
  });

  test('pity rule triggers after 4 consecutive dodges', () => {
    const evil = createEvilModule({}, () => 0.1); // always teleport
    let layout = makeLayoutMap();
    let goThroughHappened = false;
    for (let i = 0; i < 20; i++) {
      const result = evil.roll(layout, 'clear');
      if (result.move === 'goThrough') {
        goThroughHappened = true;
        assert.equal(result.registers, true);
        assert.equal(result.pityTriggered, true);
        break;
      }
      layout = result.layout;
    }
    assert.equal(goThroughHappened, true);
  });

  test('reset restores default single-width layout and clears pity', () => {
    const evil = createEvilModule({}, () => 0.1);
    let layout = makeLayoutMap();
    for (let i = 0; i < 4; i++) layout = evil.roll(layout, 'clear').layout;
    assert.equal(evil.pityCounter, 4);
    const reset = evil.resetLayout();
    assert.equal(reset.size, 19);
    assert.equal(evil.pityCounter, 0);
    assertValidLayout(reset);
  });

  test('a fake resets the dodge streak (pity counter)', () => {
    // Documented behaviour: a fake press registers normally and resets the
    // consecutive-dodge counter, so the pity rule does not fire right after it.
    let r = () => 0.1; // teleport first
    const evil = createEvilModule({}, () => r());
    let layout = makeLayoutMap();
    layout = evil.roll(layout, 'clear').layout;
    assert.equal(evil.pityCounter, 1);
    r = () => 0.95; // then a fake
    const result = evil.roll(layout, 'clear');
    assert.equal(result.move, 'fake');
    assert.equal(evil.pityCounter, 0, 'fake clears the accumulated dodges');
  });

  test('unknown button is rejected', () => {
    const evil = createEvilModule();
    assert.throws(() => evil.roll(makeLayoutMap(), 'nope'));
  });

  test('swap never produces overlapping cells over 50 rolls', () => {
    const evil = createEvilModule({}, () => 0.65);
    let layout = makeLayoutMap();
    for (let i = 0; i < 50; i++) {
      layout = evil.roll(layout, 'digit-7').layout;
      assertValidLayout(layout);
    }
  });
});
