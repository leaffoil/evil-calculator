// Builds the calculator DOM and renders views into it.
import { BUTTONS, DEFAULT_LAYOUT, actionKey } from './buttons.js';

function el(tag, className, attrs = {}) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  return node;
}

export function createUI(root, { onAction }) {
  const card = el('section', 'calculator', { 'aria-label': 'Calculator' });

  const bar = el('header', 'calculator__bar');
  const title = el('h1', 'calculator__title');
  title.textContent = 'Calculator';
  bar.append(title);

  const display = el('div', 'display');
  const expressionLine = el('div', 'display__expression', { 'aria-hidden': 'true' });
  const valueLine = el('output', 'display__value', { 'aria-live': 'polite', 'aria-atomic': 'true' });
  display.append(expressionLine, valueLine);

  const pad = el('div', 'keypad');
  const buttonsByKey = new Map();

  for (const def of BUTTONS) {
    const button = el('button', `key key--${def.kind}`, {
      type: 'button',
      'aria-label': def.aria,
      'data-id': def.id,
    });
    if (def.html) button.innerHTML = def.html; // trusted constant from buttons.js
    else button.textContent = def.label;

    const cell = DEFAULT_LAYOUT[def.id];
    button.style.gridRow = String(cell.row);
    button.style.gridColumn = `${cell.col} / span ${cell.span ?? 1}`;

    button.addEventListener('click', () => onAction(def.action));
    buttonsByKey.set(actionKey(def.action), button);
    pad.append(button);
  }

  card.append(bar, display, pad);
  root.replaceChildren(card);

  /** Shrink the value text until it fits on one line. */
  function fitValue() {
    valueLine.style.fontSize = '';
    let size = parseFloat(getComputedStyle(valueLine).fontSize);
    while (valueLine.scrollWidth > valueLine.clientWidth && size > 16) {
      size -= 2;
      valueLine.style.fontSize = `${size}px`;
    }
  }

  function render(view) {
    expressionLine.textContent = view.expression;
    valueLine.textContent = view.value;
    display.classList.toggle('display--error', view.isError);
    fitValue();
    expressionLine.scrollLeft = expressionLine.scrollWidth; // keep the newest part visible
  }

  /** Visually press the on-screen button that matches a keyboard action. */
  function flash(action) {
    const button = buttonsByKey.get(actionKey(action));
    if (!button) return;
    button.classList.add('is-pressed');
    setTimeout(() => button.classList.remove('is-pressed'), 110);
  }

  window.addEventListener('resize', fitValue);

  return { render, flash, elements: { card, display, pad, bar } };
}
