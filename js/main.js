// Calculator application wiring.
// Implements Evil Mode (Stage 2): button dodging, layout shifts, chaos counter,
// and mode toggle — without breaking normal calculator functionality.

import { createCalculator } from './calculator.js';
import { createUI } from './ui.js';
import { attachKeyboard } from './keyboard.js';
import { createEvilModule } from './evil.js';
import { DEFAULT_LAYOUT } from './layout.js';

const calculator = createCalculator();

// Evil state
let evilModule = null;
let currentLayout = null;       // Map used only in Evil Mode
let evilModeOn = false;
let chaosTotal = 0;

// Build UI
const ui = createUI(document.getElementById('app'), {
  onAction: handleAction,
  mode: 'normal',
  setMode: toggleEvil,
});

/** The single path for calculator actions (both mouse and keyboard). */
function handleAction(action) {
  const view = calculator.dispatch(action);
  ui.render(view);
}

/** Process one press in Evil Mode before the click fires. */
function processEvilPress(buttonId) {
  const result = evilModule.roll(currentLayout, buttonId);
  currentLayout = result.layout;

  // Animate the new layout. Dodges (teleport/swap/dodgeSeq) move keys;
  // fake/goThrough leave the layout unchanged.
  ui.setLayout(currentLayout, { animate: result.moved });

  // Chaos counter bumps only on actual dodges (not fake, not pity goThrough).
  if (!result.registers && result.move !== 'fake') {
    chaosTotal++;
    ui.updateChaosCounter(chaosTotal);
  }

  return result.registers;
}

/** Toggle between Normal and Evil Mode. */
function toggleEvil(newMode) {
  evilModeOn = newMode === 'evil';

  if (evilModeOn) {
    if (!evilModule) evilModule = createEvilModule({}, Math.random);
    chaosTotal = 0;
    currentLayout = evilModule.resetLayout(); // clears pity state too
    ui.setLayout(currentLayout, { animate: false });
    ui.updateChaosCounter(0);
  } else {
    // Normal Mode: restore DEFAULT_LAYOUT exactly, clear counter and pity state.
    currentLayout = null;
    if (evilModule) evilModule.resetLayout();
    chaosTotal = 0;
    ui.setLayout(DEFAULT_LAYOUT, { animate: false });
    ui.updateChaosCounter(0);
  }

  ui.render(calculator.getView());
}

// Keyboard input must never go through dodge logic — it always dispatches directly.
attachKeyboard(document, (action) => {
  ui.flash(action);
  handleAction(action);
});

// Pointerdown dodge handling (capture phase runs before the button's click handler).
document.addEventListener('pointerdown', (event) => {
  if (!evilModeOn || !evilModule) return;
  const button = event.target.closest('.key');
  if (!button) return;
  const id = button.dataset.id;
  if (!id) return;

  const goesThrough = processEvilPress(id);

  if (!goesThrough) {
    // Swallow the following click so the calculation action never fires.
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
