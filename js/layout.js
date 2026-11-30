/**
 * Layout helpers for the calculator keypad.
 *
 * 5 rows × 4 columns = 20 cells. 19 buttons → one empty cell.
 * In Evil Mode, "0" is single‑width so all buttons occupy one cell each.
 * In Normal Mode, digit-0 spans 2 cells (cols 1‑2).
 */

export const GRID = { rows: 5, cols: 4 };

/**
 * Default layout: button id → {row, col, span?}.
 * Single source of truth imported by buttons.js, evil.js and ui.js.
 * digit-0 has span:2 in Normal Mode; in Evil Mode the span is ignored
 * and digit-0 occupies only its primary cell (col 1), freeing one cell.
 */
export const DEFAULT_LAYOUT = {
  clear: { row: 1, col: 1 },
  delete: { row: 1, col: 2 },
  percent: { row: 1, col: 3 },
  divide: { row: 1, col: 4 },
  'digit-7': { row: 2, col: 1 },
  'digit-8': { row: 2, col: 2 },
  'digit-9': { row: 2, col: 3 },
  multiply: { row: 2, col: 4 },
  'digit-4': { row: 3, col: 1 },
  'digit-5': { row: 3, col: 2 },
  'digit-6': { row: 3, col: 3 },
  subtract: { row: 3, col: 4 },
  'digit-1': { row: 4, col: 1 },
  'digit-2': { row: 4, col: 2 },
  'digit-3': { row: 4, col: 3 },
  add: { row: 4, col: 4 },
  'digit-0': { row: 5, col: 1, span: 2 },   // double‑width in Normal Mode
  decimal: { row: 5, col: 3 },
  equals: { row: 5, col: 4 },
};

/** The one cell not occupied by any button. */
export function findEmptyCell(layout) {
  const occupied = new Set();
  for (const [, cell] of Object.entries(layout)) {
    occupied.add(`${cell.row}:${cell.col}`);
  }
  for (let row = 1; row <= GRID.rows; row++) {
    for (let col = 1; col <= GRID.cols; col++) {
      if (!occupied.has(`${row}:${col}`)) return { row, col };
    }
  }
  throw new Error('No empty cell found — layout has more than 19 buttons');
}

/** Check that a cell coordinate is inside the 5×4 grid. */
export function isValidCell({ row, col }) {
  return row >= 1 && row <= GRID.rows && col >= 1 && col <= GRID.cols;
}

/** Validate a full layout: exactly 19 entries, in-bounds and unique cells. */
export function validateLayout(layout) {
  const entries = Object.entries(layout);
  if (entries.length !== 19) throw new Error(`Expected 19 buttons, got ${entries.length}`);

  const cells = new Set();
  for (const [, cell] of entries) {
    if (!isValidCell(cell)) throw new Error(`Cell out of bounds: ${cell.row}:${cell.col}`);
    const key = `${cell.row}:${cell.col}`;
    if (cells.has(key)) throw new Error(`Duplicate cell: ${key}`);
    cells.add(key);
  }
  return true;
}

/** Find a button id that currently occupies the given cell, or null. */
export function buttonAt(layout, { row, col }) {
  for (const [id, cell] of Object.entries(layout)) {
    if (cell.row === row && cell.col === col) return id;
  }
  return null;
}
