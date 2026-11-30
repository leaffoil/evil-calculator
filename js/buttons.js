// Single source of truth for the keypad: what each button is, what it does,
// and where it sits by default. Evil mode (Stage 2) rearranges `layout`, never `BUTTONS`.

import { DEFAULT_LAYOUT } from './layout.js';

const BACKSPACE_ICON =
  '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" ' +
  'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M9 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6-7z"/>' +
  '<path d="m12 9.5 5 5m0-5-5 5"/></svg>';

export const BUTTONS = [
  { id: 'clear', label: 'AC', aria: 'All clear', kind: 'function', action: { type: 'clear' } },
  { id: 'delete', html: BACKSPACE_ICON, aria: 'Delete', kind: 'function', action: { type: 'delete' } },
  { id: 'percent', label: '%', aria: 'Percent', kind: 'function', action: { type: 'percent' } },
  { id: 'divide', label: '÷', aria: 'Divide', kind: 'operator', action: { type: 'operator', value: '/' } },
  { id: 'digit-7', label: '7', aria: '7', kind: 'digit', action: { type: 'digit', value: '7' } },
  { id: 'digit-8', label: '8', aria: '8', kind: 'digit', action: { type: 'digit', value: '8' } },
  { id: 'digit-9', label: '9', aria: '9', kind: 'digit', action: { type: 'digit', value: '9' } },
  { id: 'multiply', label: '×', aria: 'Multiply', kind: 'operator', action: { type: 'operator', value: '*' } },
  { id: 'digit-4', label: '4', aria: '4', kind: 'digit', action: { type: 'digit', value: '4' } },
  { id: 'digit-5', label: '5', aria: '5', kind: 'digit', action: { type: 'digit', value: '5' } },
  { id: 'digit-6', label: '6', aria: '6', kind: 'digit', action: { type: 'digit', value: '6' } },
  { id: 'subtract', label: '−', aria: 'Subtract', kind: 'operator', action: { type: 'operator', value: '-' } },
  { id: 'digit-1', label: '1', aria: '1', kind: 'digit', action: { type: 'digit', value: '1' } },
  { id: 'digit-2', label: '2', aria: '2', kind: 'digit', action: { type: 'digit', value: '2' } },
  { id: 'digit-3', label: '3', aria: '3', kind: 'digit', action: { type: 'digit', value: '3' } },
  { id: 'add', label: '+', aria: 'Add', kind: 'operator', action: { type: 'operator', value: '+' } },
  { id: 'digit-0', label: '0', aria: '0', kind: 'digit', action: { type: 'digit', value: '0' } },
  { id: 'decimal', label: '.', aria: 'Decimal point', kind: 'digit', action: { type: 'decimal' } },
  { id: 'equals', label: '=', aria: 'Equals', kind: 'equals', action: { type: 'equals' } },
];

/** Stable lookup key for an action, used to find the matching on-screen button. */
export function actionKey(action) {
  return action.value !== undefined ? `${action.type}:${action.value}` : action.type;
}