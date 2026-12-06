// Builds the calculator DOM and renders views into it.
import { BUTTONS, actionKey } from './buttons.js';
import { DEFAULT_LAYOUT, validateLayout } from './layout.js';
import { aggressionPercent, aggressionState } from './aggression.js';

/** How long a taunt stays on screen before fading out. */
const TAUNT_VISIBLE_MS = 2000;

function el(tag, className, attrs = {}) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  return node;
}

/** Build the single-width starting layout used in Evil Mode (19 buttons, 1 empty cell). */
function makeEvilLayout() {
  const layout = {};
  for (const [id, cell] of Object.entries(DEFAULT_LAYOUT)) {
    layout[id] = { row: cell.row, col: cell.col }; // drop any span
  }
  return layout;
}

/**
 * Create the calculator UI.
 *
 * @param {HTMLElement} root
 * @param {{ onAction: function, onResetLayout: function, onToggleMute: function }} opts
 * @returns {object} API: render, flash, setLayout, setModeUI, updateChaosCounter,
 *                       updateAggression, playTransition, setMuted, elements
 */
export function createUI(root, { onAction, onResetLayout, onToggleMute }) {
  const card = el('section', 'calculator', { 'aria-label': 'Calculator' });

  // --- Header. In Normal Mode it looks exactly like Stage 1 (title only). ---
  const bar = el('header', 'calculator__bar');
  const title = el('h1', 'calculator__title');
  title.textContent = 'Calculator';

  // Evil-only controls: hidden until the card carries data-mode="evil".
  const evilControls = el('div', 'calculator__evil-controls');
  const indicator = el('span', 'calculator__evil-indicator');
  indicator.textContent = 'evil';
  const chaosCounter = el('span', 'calculator__chaos-counter', {
    'aria-live': 'polite',
    'aria-label': 'Chaos counter',
  });
  chaosCounter.textContent = '0';
  const resetBtn = el('button', 'calculator__reset-layout', {
    type: 'button',
    'aria-label': 'Reset layout to default',
  });
  resetBtn.textContent = 'Layout';
  resetBtn.addEventListener('click', () => onResetLayout());

  // Mute toggle — only ever visible alongside the other Evil-only controls.
  const muteBtn = el('button', 'calculator__mute', {
    type: 'button',
    'aria-label': 'Mute sound',
    'aria-pressed': 'false',
  });
  muteBtn.innerHTML =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/></svg>';
  muteBtn.addEventListener('click', () => onToggleMute());

  evilControls.append(indicator, chaosCounter, muteBtn, resetBtn);
  bar.append(title, evilControls);

  // Evil-only aggression strip: eye, bar, status label. It sits in normal flow
  // between the header and display, so it never covers the display or keys.
  const aggression = el('div', 'calculator__aggression');
  const eye = el('span', 'calculator__eye', { 'aria-hidden': 'true' });
  eye.innerHTML =
    '<span class="calculator__eye-pupil"></span><span class="calculator__eye-lid"></span>';
  const meter = el('div', 'aggression-meter', {
    role: 'progressbar',
    'aria-label': 'Aggression',
    'aria-valuemin': '0',
    'aria-valuemax': '100',
    'aria-valuenow': '0',
  });
  const meterFill = el('div', 'aggression-meter__fill');
  meter.append(meterFill);
  const aggressionLabel = el('span', 'calculator__aggression-label', { 'aria-live': 'polite' });
  aggressionLabel.textContent = 'CALM';
  aggression.append(eye, meter, aggressionLabel);

  const display = el('div', 'display');
  const expressionLine = el('div', 'display__expression', { 'aria-hidden': 'true' });
  const valueLine = el('output', 'display__value', { 'aria-live': 'polite', 'aria-atomic': 'true' });
  // Evil Mode taunt pill. It is absolutely positioned so it never shifts the
  // keypad, and it only appears while the card is in Evil Mode.
  const tauntLine = el('div', 'calculator__taunt', {
    'aria-live': 'polite',
    'aria-atomic': 'true',
  });
  display.append(expressionLine, valueLine, tauntLine);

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

    // A dodged press is flagged by main.js after pointerdown; swallow the click.
    button.addEventListener('click', () => {
      if (button.dataset.evilDodged) {
        delete button.dataset.evilDodged;
        return;
      }
      onAction(def.action);
    });

    buttonsByKey.set(actionKey(def.action), button);
    buttonsById.set(def.id, button);
    pad.append(button);
  }

  card.append(bar, aggression, display, pad);
  root.replaceChildren(card);

  // Start exactly like Stage 1: normal layout and no evil UI at all.
  setLayout(DEFAULT_LAYOUT, { animate: false });
  setModeUI('normal');

  /** Apply a layout (Map or plain object) to the keypad buttons. */
  function setLayout(layout, { animate = false } = {}) {
    const entries = layout instanceof Map ? [...layout.entries()] : Object.entries(layout);
    const plain = Object.fromEntries(entries);
    try {
      validateLayout(plain);
    } catch (e) {
      console.error('Invalid layout:', e);
      return;
    }

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const doAnimate = animate && !reducedMotion;

    // FLIP: first — record current positions.
    const first = new Map();
    if (doAnimate) {
      for (const button of pad.querySelectorAll('.key')) {
        first.set(button, button.getBoundingClientRect());
      }
    }

    // last — write positions directly as CSS properties.
    for (const [id, cell] of entries) {
      const span = cell.span ?? 1;
      const button = buttonsById.get(id);
      if (!button) continue;
      button.style.gridRow = String(cell.row);
      button.style.gridColumn = `${cell.col} / span ${span}`;
    }

    // invert + play.
    if (doAnimate) {
      for (const [button, before] of first) {
        const after = button.getBoundingClientRect();
        const dx = before.left - after.left;
        const dy = before.top - after.top;
        if (dx === 0 && dy === 0) continue;
        button.style.transition = 'none';
        button.style.transform = `translate(${dx}px, ${dy}px)`;
        void button.offsetWidth; // force reflow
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
  }

  /** Show or hide the Evil-only UI and set the card attribute. */
  function setModeUI(mode) {
    if (mode === 'evil') card.setAttribute('data-mode', 'evil');
    else card.removeAttribute('data-mode');
  }

  /** Update the chaos counter display. */
  function updateChaosCounter(count) {
    chaosCounter.textContent = String(count);
  }

  let lastAggression = null;

  /** Reflect the derived aggression on the eye, bar and label. */
  function updateAggression(percent, state) {
    if (percent === lastAggression) return;
    lastAggression = percent;
    aggression.dataset.state = state.key;
    aggressionLabel.textContent = state.label;
    meterFill.style.width = `${percent}%`;
    meter.setAttribute('aria-valuenow', String(percent));
    meter.setAttribute('aria-valuetext', `${percent}% ${state.label}`);
  }

  // Pupil tracking. One frame at a time keeps pointer movement cheap; the
  // range grows with aggression so a calm eye only peeks, an angry one follows.
  let lookFrame = null;
  document.addEventListener('pointermove', (event) => {
    if (!card.hasAttribute('data-mode') || lookFrame !== null) return;
    const { clientX, clientY } = event;
    lookFrame = requestAnimationFrame(() => {
      lookFrame = null;
      const box = eye.getBoundingClientRect();
      const state = aggression.dataset.state;
      const range = state === 'calm' ? 1.5 : state === 'suspicious' ? 2.5 : 3.5;
      const dx = Math.max(-1, Math.min(1, (clientX - (box.left + box.width / 2)) / (box.width / 2)));
      const dy = Math.max(-1, Math.min(1, (clientY - (box.top + box.height / 2)) / (box.height / 2)));
      eye.style.setProperty('--look-x', `${(dx * range).toFixed(1)}px`);
      eye.style.setProperty('--look-y', `${(dy * range).toFixed(1)}px`);
    });
  });

  /** Reflect the saved mute state on the speaker button. */
  function setMuted(muted) {
    muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    muteBtn.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
    muteBtn.innerHTML =
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" ' +
      'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M11 5 6 9H3v6h3l5 4z"/>' +
      (muted
        ? '<path d="m16 9 5 6m0-6-5 6"/>'
        : '<path d="M15.5 8.5a5 5 0 0 1 0 7"/>') +
      '</svg>';
  }

  let tauntTimer = null;
  let tauntClearTimer = null;

  /** Show a taunt, replacing any current one, then fade it out automatically. */
  function showTaunt(text) {
    if (!text) {
      clearTaunt();
      return;
    }
    if (tauntTimer !== null) clearTimeout(tauntTimer);
    if (tauntClearTimer !== null) clearTimeout(tauntClearTimer);
    tauntClearTimer = null;
    tauntLine.textContent = text;
    tauntLine.classList.remove('is-visible');
    void tauntLine.offsetWidth; // restart the fade if one is already running
    tauntLine.classList.add('is-visible');
    tauntTimer = setTimeout(() => {
      tauntTimer = null;
      tauntLine.classList.remove('is-visible');
      // Let the fade finish before emptying the polite live region.
      tauntClearTimer = setTimeout(() => {
        tauntClearTimer = null;
        if (!tauntLine.classList.contains('is-visible')) tauntLine.textContent = '';
      }, 220);
    }, TAUNT_VISIBLE_MS);
  }

  /** Hide the current taunt immediately (also cancels its timers). */
  function clearTaunt() {
    if (tauntTimer !== null) {
      clearTimeout(tauntTimer);
      tauntTimer = null;
    }
    if (tauntClearTimer !== null) {
      clearTimeout(tauntClearTimer);
      tauntClearTimer = null;
    }
    tauntLine.classList.remove('is-visible');
    tauntLine.textContent = '';
  }

  /** Brief transition when the hidden mode changes. */
  function playTransition(toEvil) {
    const cls = toEvil ? 'mode-transition--evil' : 'mode-transition--normal';
    card.classList.remove('mode-transition--evil', 'mode-transition--normal');
    void card.offsetWidth; // restart the animation if it is already running
    card.classList.add(cls);
    setTimeout(() => card.classList.remove(cls), 600);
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
    setModeUI,
    updateChaosCounter,
    updateAggression,
    playTransition,
    setMuted,
    showTaunt,
    clearTaunt,
    elements: { card, display, pad, bar },
  };
}

export { makeEvilLayout };
