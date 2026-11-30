// Calculator application wiring.
// Normal Mode looks exactly like Stage 1. A hidden easter-egg mode exists;
// the detector module owns its trigger, and the rest of the app just reacts
// when the detector reports a completed sequence.

import { createCalculator } from './calculator.js';
import { createUI } from './ui.js';
import { attachKeyboard } from './keyboard.js';
import { createEvilModule } from './evil.js';
import { createSequenceDetector, SECRET_WINDOW_MS } from './secret.js';
import { DEFAULT_LAYOUT } from './layout.js';

const calculator = createCalculator();

// Hidden mode state
let evilModule = null;
let currentLayout = null; // Map used only in Evil Mode
let evilModeOn = false;
let chaosTotal = 0;

const secret = createSequenceDetector({ key: '6', count: 6, windowMs: SECRET_WINDOW_MS });

const ui = createUI(document.getElementById('app'), {
  onAction: handleAction,
  onResetLayout: () => switchMode('normal'),
});

/** The single path for calculator actions (on-screen clicks and keyboard). */
function handleAction(action) {
  const view = calculator.dispatch(action);
  ui.render(view);

  // Only *registered* presses feed the hidden sequence. Dodged pointer presses
  // never reach this function, so they neither advance nor reset the streak.
  if (secret.record(action)) switchMode(evilModeOn ? 'normal' : 'evil');
}

/** Swap modes: clear the display, move keys, show/hide evil-only UI. */
function switchMode(mode) {
  const toEvil = mode === 'evil';
  evilModeOn = toEvil;

  // Clear the calculator so the "666666" streak is not left on screen.
  ui.render(calculator.dispatch({ type: 'clear' }));

  if (toEvil) {
    if (!evilModule) evilModule = createEvilModule({}, Math.random);
    chaosTotal = 0;
    currentLayout = evilModule.resetLayout(); // clears pity state
    ui.setLayout(currentLayout, { animate: false });
  } else {
    currentLayout = null;
    if (evilModule) evilModule.resetLayout(); // clear pity state
    chaosTotal = 0;
    ui.setLayout(DEFAULT_LAYOUT, { animate: false });
  }

  ui.updateChaosCounter(chaosTotal);
  ui.setModeUI(mode);
  ui.playTransition(toEvil);
}

/** Process one press in Evil Mode before the click fires. */
function processEvilPress(buttonId) {
  const result = evilModule.roll(currentLayout, buttonId);
  currentLayout = result.layout;

  // Dodges physically move keys; fake/goThrough leave positions unchanged.
  ui.setLayout(currentLayout, { animate: result.moved });

  // Only actual dodges bump the chaos counter (not fake, not pity goThrough).
  if (!result.registers && result.move !== 'fake') {
    chaosTotal++;
    ui.updateChaosCounter(chaosTotal);
  }

  return result.registers;
}

// Keyboard input never goes through dodge logic — it dispatches directly, but
// still feeds the hidden sequence because those presses *are* registered.
attachKeyboard(document, (action) => {
  ui.flash(action);
  handleAction(action);
});

// Pointerdown dodge handling (capture phase runs before the button's click).
document.addEventListener('pointerdown', (event) => {
  if (!evilModeOn || !evilModule) return;
  const button = event.target.closest('.key');
  if (!button) return;
  const id = button.dataset.id;
  if (!id) return;

  const goesThrough = processEvilPress(id);
  if (!goesThrough) {
    // Swallow the following click so the action never fires.
    button.dataset.evilDodged = '1';
    button.classList.add('evil-dodged');
    setTimeout(() => {
      button.classList.remove('evil-dodged');
      delete button.dataset.evilDodged;
    }, 250);
  } else {
    delete button.dataset.evilDodged;
  }
}, true);

// Initial render
ui.render(calculator.getView());
