import { createCalculator } from './calculator.js';
import { createUI } from './ui.js';
import { attachKeyboard } from './keyboard.js';

const calculator = createCalculator();

function handleAction(action) {
  ui.render(calculator.dispatch(action));
}

const ui = createUI(document.getElementById('app'), { onAction: handleAction });

attachKeyboard(document, (action) => {
  ui.flash(action);
  handleAction(action);
});

ui.render(calculator.getView());
