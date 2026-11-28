// Single source of truth for the keypad: what each button is, what it does,
// and where it sits by default. Evil mode (Stage 2) rearranges `layout`, never `BUTTONS`.

export const GRID = { rows: 5, cols: 4 };

const BACKSPACE_ICON =
  '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" ' +
  'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M9 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6-7z"/>' +
  '<path d="m12 9.5 5 5m0-5-5 5"/></svg>';

const digit = (n) => ({
  id: `digit-${n}`,
  label: String(n),
  aria: String(n),
  kind: 'digit',
  action: { type: 'digit', value: String(n) },
});

export const BUTTONS = [
  { id: 'clear', label: 'AC', aria: 'All clear', kind: 'function', action: { type: 'clear' } },
  { id: 'delete', html: BACKSPACE_ICON, aria: 'Delete', kind: 'function', action: { type: 'delete' } },
  { id: 'percent', label: '%', aria: 'Percent', kind: 'function', action: { type: 'percent' } },
  { id: 'divide', label: '\u00f7', aria: 'Divide', kind: 'operator', action: { type: 'operator', value: '/' } },
  digit(7), digit(8), digit(9),
  { id: 'multiply', label: '\u00d7', aria: 'Multiply', kind: 'operator', action: { type: 'operator', value: '*' } },
  digit(4), digit(5), digit(6),
  { id: 'subtract', label: '\u2212', aria: 'Subtract', kind: 'operator', action: { type: 'operator', value: '-' } },
  digit(1), digit(2), digit(3),
  { id: 'add', label: '+', aria: 'Add', kind: 'operator', action: { type: 'operator', value: '+' } },
  digit(0),
  { id: 'decimal', label: '.', aria: 'Decimal point', kind: 'digit', action: { type: 'decimal' } },
  { id: 'equals', label: '=', aria: 'Equals', kind: 'equals', action: { type: 'equals' } },
];

// 1-based grid cells. "0" is double width in the classic layout.
export const DEFAULT_LAYOUT = {
  clear: { row: 1, col: 1 }, delete: { row: 1, col: 2 }, percent: { row: 1, col: 3 }, divide: { row: 1, col: 4 },
  'digit-7': { row: 2, col: 1 }, 'digit-8': { row: 2, col: 2 }, 'digit-9': { row: 2, col: 3 }, multiply: { row: 2, col: 4 },
  'digit-4': { row: 3, col: 1 }, 'digit-5': { row: 3, col: 2 }, 'digit-6': { row: 3, col: 3 }, subtract: { row: 3, col: 4 },
  'digit-1': { row: 4, col: 1 }, 'digit-2': { row: 4, col: 2 }, 'digit-3': { row: 4, col: 3 }, add: { row: 4, col: 4 },
  'digit-0': { row: 5, col: 1, span: 2 }, decimal: { row: 5, col: 3 }, equals: { row: 5, col: 4 },
};

/** Stable lookup key for an action, used to find the matching on-screen button. */
export function actionKey(action) {
  return action.value !== undefined ? `${action.type}:${action.value}` : action.type;
}
