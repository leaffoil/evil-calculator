// Calculator application wiring.
// Normal Mode looks exactly like Stage 1. A hidden easter-egg mode exists;
// the detector module owns its trigger, and the rest of the app just reacts
// when the detector reports a completed sequence.

import { createCalculator } from './calculator.js';
import { createUI } from './ui.js';
import { attachKeyboard } from './keyboard.js';
import { createEvilModule } from './evil.js';
import { createSequenceDetector, SECRET_WINDOW_MS } from './secret.js';
import { createSoundSystem } from './sound.js';
import { createTauntPicker } from './taunts.js';
import { DEFAULT_LAYOUT } from './layout.js';
import { AGGRESSION_PER_DODGE, aggressionPercent, aggressionState } from './aggression.js';

const calculator = createCalculator();

// Hidden mode state
let evilModule = null;
let currentLayout = null; // Map used only in Evil Mode
let evilModeOn = false;
let chaosTotal = 0;
let skipNextTick = false; // fake/pity sounds replace the generic press tick
let recoveryTimer = null;

/** Inactivity window before one dodge's worth of aggression fades. */
const RECOVERY_MS = 3000;

const secret = createSequenceDetector({ key: '6', count: 6, windowMs: SECRET_WINDOW_MS });
const sound = createSoundSystem();
const taunts = createTauntPicker();

const ui = createUI(document.getElementById('app'), {
  onAction: handleAction,
  onResetLayout: () => switchMode('normal'),
  onToggleMute: () => {
    sound.setMuted(!sound.muted);
    ui.setMuted(sound.muted);
  },
});
ui.setMuted(sound.muted);

/** Write the one chaos value to the counter and the derived aggression bar. */
function setChaos(next) {
  chaosTotal = Math.min(100, Math.max(0, next));
  ui.updateChaosCounter(chaosTotal);
  const percent = aggressionPercent(chaosTotal);
  ui.updateAggression(percent, aggressionState(percent));
}

/** Restart the inactivity countdown; one dodge's worth fades per quiet window. */
function noteActivity() {
  if (!evilModeOn) return;
  if (recoveryTimer !== null) clearInterval(recoveryTimer);
  recoveryTimer = setInterval(() => {
    if (chaosTotal > 0) setChaos(chaosTotal - AGGRESSION_PER_DODGE);
  }, RECOVERY_MS);
}

function stopRecovery() {
  if (recoveryTimer !== null) {
    clearInterval(recoveryTimer);
    recoveryTimer = null;
  }
}

/** The single path for calculator actions (on-screen clicks and keyboard). */
function handleAction(action) {
  const view = calculator.dispatch(action);
  ui.render(view);

  // A press that actually registers calms the calculator down a little.
  if (evilModeOn) {
    if (chaosTotal > 0) setChaos(chaosTotal - AGGRESSION_PER_DODGE);
    noteActivity();
  }

  // Sound is a side effect only — it never influences the calculator result.
  if (view.isError) {
    sound.play('error');
  } else if (skipNextTick) {
    skipNextTick = false; // a fake/pity sound already covered this press
  } else {
    sound.play(evilModeOn ? 'tickEvil' : 'tickNormal', {
      keyDigit: action.type === 'digit' ? action.value : undefined,
    });
  }

  // Only *registered* presses feed the hidden sequence. Dodged pointer presses
  // never reach this function, so they neither advance nor reset the streak.
  if (secret.record(action)) switchMode(evilModeOn ? 'normal' : 'evil');
}

/** Swap modes: clear the display, move keys, show/hide evil-only UI. */
function switchMode(mode) {
  const toEvil = mode === 'evil';
  evilModeOn = toEvil;

  // Each mode switch starts a fresh taunt session (milestones included).
  taunts.reset();
  ui.clearTaunt();

  // Clear the calculator so a fresh session starts on a clean display.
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

  setChaos(0);
  ui.setModeUI(mode);
  if (toEvil) noteActivity();
  else stopRecovery();
  ui.playTransition(toEvil);
  sound.play(toEvil ? 'enterEvil' : 'leaveEvil');

  // One welcome taunt when entering; nothing is said on the way out.
  if (toEvil) {
    const welcome = taunts.pick({ welcome: true });
    if (welcome) ui.showTaunt(welcome);
  }
}

/** Process one press in Evil Mode before the click fires. */
function processEvilPress(buttonId) {
  noteActivity();
  const result = evilModule.roll(currentLayout, buttonId);
  currentLayout = result.layout;

  // A dodge/fake/pity sound replaces the ordinary press tick.
  const dodgeSounds = { teleport: 'dodgeTeleport', swap: 'dodgeSwap', dodgeSeq: 'dodgeSeq' };
  if (dodgeSounds[result.move]) {
    sound.play(dodgeSounds[result.move]);
  } else if (result.move === 'fake') {
    sound.play('fake');
    skipNextTick = true;
  } else if (result.pityTriggered) {
    sound.play('pity');
    skipNextTick = true;
  }

  // Dodges physically move keys; fake/goThrough leave positions unchanged.
  ui.setLayout(currentLayout, { animate: result.moved });

  // Only actual dodges bump the chaos counter (not fake, not pity goThrough).
  if (!result.registers && result.move !== 'fake') {
    setChaos(chaosTotal + AGGRESSION_PER_DODGE);
  }

  // React to what just happened. Milestones stay keyed to dodge count, so the
  // aggression percentage is converted back to dodge-equivalents for taunts.
  const taunt = taunts.pick({
    move: result.move,
    pityTriggered: result.pityTriggered,
    chaosTotal: chaosTotal / AGGRESSION_PER_DODGE,
  });
  if (taunt) ui.showTaunt(taunt);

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
