// Builds the calculator DOM and renders views into it.
import { BUTTONS, actionKey } from './buttons.js';
import { DEFAULT_LAYOUT, validateLayout } from './layout.js';

function el(tag, className, attrs = {}) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  return node;
}

/** Build the single-width (Evil Mode) starting layout: 19 buttons, 1 empty cell. */
function makeEvilLayout() {
  // Clone DEFAULT_LAYOUT but drop digit-0's span. Importing DEFAULT_LAYOUT here
  // keeps a single source of truth (layout.js).
  return {
    clear: { row: 1, col: 1 }, delete: { row: 1, col: 2 },
    percent: { row: 1, col: 3 }, divide: { row: 1, col: 4 },
    'digit-7': { row: 2, col: 1 }, 'digit-8': { row: 2, col: 2 },
    'digit-9': { row: 2, col: 3 }, multiply: { row: 2, col: 4 },
    'digit-4': { row: 3, col: 1 }, 'digit-5': { row: 3, col: 2 },
    'digit-6': { row: 3, col: 3 }, subtract: { row: 3, col: 4 },
    'digit-1': { row: 4, col: 1 }, 'digit-2': { row: 4, col: 2 },
    'digit-3': { row: 4, col: 3 }, add: { row: 4, col: 4 },
    'digit-0': { row: 5, col: 1 }, // single-width, frees (5,2)
    decimal: { row: 5, col: 3 }, equals: { row: 5, col: 4 },
  };
}

/**
 * Create the calculator UI.
 *
 * @param {HTMLElement} root   Element whose children are replaced by the app.
 * @param {{ onAction: function, mode: string, setMode: function }} opts
 * @returns {object} API: render, flash, setLayout, updateChaosCounter, elements, mode
 */
export function createUI(root, { onAction, mode = 'normal', setMode }) {
  const card = el('section', 'calculator', { 'aria-label': 'Calculator' });

  // --- Header bar with mode toggle, chaos counter and Reset Layout ---
  const bar = el('header', 'calculator__bar');
  const title = el('h1', 'calculator__title');
  title.textContent = 'Calculator';

  const modeToggle = el('button', 'calculator__mode-toggle', {
    type: 'button', 'aria-pressed': 'false', 'aria-label': 'Toggle Evil Mode',
  });

  const chaosCounter = el('span', 'calculator__chaos-counter', {
    'aria-live': 'polite', 'aria-label': 'Chaos counter',
  });
  chaosCounter.textContent = '0';

  const resetBtn = el('button', 'calculator__reset-layout', {
    type: 'button', 'aria-label': 'Reset layout to default',
  });
  resetBtn.textContent = 'Layout';

  let currentMode = mode;

  function updateModeLabel(modeValue) {
    if (modeValue === 'evil') {
      modeToggle.textContent = 'Evil';
      modeToggle.setAttribute('aria-pressed', 'true');
      modeToggle.setAttribute('aria-label', 'Switch to Normal Mode');
    } else {
      modeToggle.textContent = 'Normal';
      modeToggle.setAttribute('aria-pressed', 'false');
      modeToggle.setAttribute('aria-label', 'Toggle Evil Mode');
    }
  }

  modeToggle.addEventListener('click', () => {
    const next = currentMode === 'normal' ? 'evil' : 'normal';
    currentMode = next;
    updateModeLabel(next);
    setMode(next);
  });

  resetBtn.addEventListener('click', () => {
    currentMode = 'normal';
    updateModeLabel('normal');
    chaosCounter.textContent = '0';
    setMode('normal');
  });

  updateModeLabel(currentMode);
  bar.append(title, modeToggle, chaosCounter, resetBtn);
  // -------------------------------------------------------------------

  const display = el('div', 'display');
  const expressionLine = el('div', 'display__expression', { 'aria-hidden': 'true' });
  const valueLine = el('output', 'display__value', { 'aria-live': 'polite', 'aria-atomic': 'true' });
  display.append(expressionLine, valueLine);

  const pad = el('div', 'keypad');
  const buttonsByKey = new Map();
  const buttonsById = new Map();

  for (const def of BUTTONS) {
    const button = el('button', `key key--${def.kind}`, {
      type: 'button',
      'aria-label': def.aria,
      'data-id': def.id,
    });
    if (def.html) button.innerHTML = def.html; // trusted constant from buttons.js
    else button.textContent = def.label;

    // Click handling — main.js sets button.dataset.evilDodged after a pointerdown
    // dodge so the following click is swallowed (no calculation action fires).
    button.addEventListener('click', () => {
      if (button.dataset.evilDodged) {
        button.dataset.evilDodged = '';
        return;
      }
      onAction(def.action);
    });

    buttonsByKey.set(actionKey(def.action), button);
    buttonsById.set(def.id, button);
    pad.append(button);
  }

  card.append(bar, display, pad);
  root.replaceChildren(card);

  // Apply the starting layout once buttons exist.
  setLayout(mode === 'evil' ? makeEvilLayout() : DEFAULT_LAYOUT, { animate: false });

  /** Apply a layout Map (or plain object) to the keypad buttons. */
  function setLayout(layout, { animate = false } = {}) {
    // Accept Map or object
    const entries = layout instanceof Map ? [...layout.entries()] : Object.entries(layout);
    const plain = Object.fromEntries(entries);
    try {
      validateLayout(plain);
    } catch (e) {
      console.error('Invalid layout:', e);
      return;
    }

    // Record current screen positions for FLIP (First)
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const doAnimate = animate && !reducedMotion;
    const first = new Map();
    if (doAnimate) {
      for (const button of pad.querySelectorAll('.key')) {
        first.set(button, button.getBoundingClientRect());
      }
    }

    // Apply final grid positions (Last): set style.gridRow / style.gridColumn directly.
    for (const [id, cell] of entries) {
      const span = cell.span ?? 1;
      const button = buttonsById.get(id);
      if (!button) continue;
      button.style.gridRow = String(cell.row);
      button.style.gridColumn = `${cell.col} / span ${span}`;
    }

    // FLIP: invert and play.
    if (doAnimate) {
      for (const [button, before] of first) {
        if (!buttonsById.has(button.dataset.id)) continue;
        const after = button.getBoundingClientRect();
        const dx = before.left - after.left;
        const dy = before.top - after.top;
        if (dx === 0 && dy === 0) continue;
        button.style.transition = 'none';
        button.style.transform = `translate(${dx}px, ${dy}px)`;
        // Force reflow, then animate to the identity transform.
        void button.offsetWidth;
        requestAnimationFrame(() => {
          button.style.transition = 'transform 250ms ease';
          button.style.transform = '';
          const clear = () => {
            button.style.transition = '';
            button.style.transform = '';
            button.removeEventListener('transitionend', clear);
          };
          button.addEventListener('transitionend', clear);
        });
      }
    }

    // Reflect evil mode on the card (data-mode="evil")
    if (currentMode === 'evil') card.setAttribute('data-mode', 'evil');
    else card.removeAttribute('data-mode');
  }

  /** Update the chaos counter display. */
  function updateChaosCounter(count) {
    chaosCounter.textContent = String(count);
  }

  /** Shrink the value text until it fits on one line. */
  function fitValue() {
    valueLine.style.fontSize = '';
    let size = parseFloat(getComputedStyle(valueLine).fontSize);
    while (valueLine.scrollWidth > valueLine.clientWidth && size > 16) {
      size -= 2;
      valueLine.style.fontSize = `${size}px`;
    }
  }

  /** Render a calculator view into the display. */
  function render(view) {
    expressionLine.textContent = view.expression;
    valueLine.textContent = view.value;
    display.classList.toggle('display--error', view.isError);
    fitValue();
    expressionLine.scrollLeft = expressionLine.scrollWidth;
  }

  /** Visually press the on-screen button that matches a keyboard action. */
  function flash(action) {
    const button = buttonsByKey.get(actionKey(action));
    if (!button) return;
    button.classList.add('is-pressed');
    setTimeout(() => button.classList.remove('is-pressed'), 110);
  }

  window.addEventListener('resize', fitValue);

  return {
    render,
    flash,
    setLayout,
    updateChaosCounter,
    elements: { card, display, pad, bar },
    get mode() { return currentMode; },
  };
}
