// Keyboard support. `keyToAction` is pure so it can be tested without a browser.

const OPERATOR_KEYS = { '+': '+', '-': '-', '*': '*', x: '*', X: '*', '/': '/' };

export function keyToAction(event) {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  const { key } = event;

  if (key >= '0' && key <= '9' && key.length === 1) return { type: 'digit', value: key };
  if (key === '.' || key === ',') return { type: 'decimal' };
  if (key in OPERATOR_KEYS) return { type: 'operator', value: OPERATOR_KEYS[key] };
  if (key === '=' || key === 'Enter') return { type: 'equals' };
  if (key === '%') return { type: 'percent' };
  if (key === 'Backspace') return { type: 'delete' };
  if (key === 'Escape' || key === 'Delete' || key === 'c' || key === 'C') return { type: 'clear' };
  return null;
}

/**
 * Listen for key presses and call `onAction(action)`.
 * Enter always means "equals", even if a button has focus; Space still activates
 * the focused button, so keyboard-only users can tab to any key.
 */
export function attachKeyboard(target, onAction) {
  const handler = (event) => {
    const action = keyToAction(event);
    if (!action) return;
    event.preventDefault();
    if (event.repeat && action.type !== 'delete') return;
    onAction(action);
  };
  target.addEventListener('keydown', handler);
  return () => target.removeEventListener('keydown', handler);
}
