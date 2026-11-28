// Calculator state machine: turns actions (digit, operator, equals...) into a view.
// No DOM access, so it can be tested in Node.
import { evaluate, CalcError } from './engine.js';
import { formatNumber, formatEntry, OPERATOR_SYMBOLS } from './format.js';

const MAX_DIGITS = 15;

function initialState() {
  return {
    tokens: [],          // committed pieces: number strings and operators
    entry: '0',          // number being typed (null right after an operator)
    replaceEntry: false, // entry is a computed value; typing starts a new number
    expression: '',      // line shown above the value after "="
    justEvaluated: false,
    lastOp: null,        // { op, operand } for repeated "="
    error: null,
  };
}

function countDigits(str) {
  return str.replace(/[^0-9]/g, '').length;
}

function toNumbers(tokens) {
  return tokens.map((t, i) => (i % 2 === 0 ? Number(t) : t));
}

function tokensToText(tokens) {
  return tokens
    .map((t, i) => (i % 2 === 0 ? formatEntry(String(t)) : OPERATOR_SYMBOLS[t]))
    .join(' ');
}

export function createCalculator() {
  let s = initialState();

  function fail(error, expressionTokens) {
    if (!(error instanceof CalcError)) throw error;
    s = initialState();
    s.error = error.message;
    s.expression = expressionTokens ? `${tokensToText(expressionTokens)} =` : '';
  }

  function digit(d) {
    if (s.justEvaluated) {
      s = initialState();
      s.entry = d;
      return;
    }
    if (s.entry === null || s.replaceEntry || s.entry === '0') {
      s.entry = d;
      s.replaceEntry = false;
      return;
    }
    if (countDigits(s.entry) >= MAX_DIGITS) return;
    s.entry += d;
  }

  function decimal() {
    if (s.justEvaluated) {
      s = initialState();
      s.entry = '0.';
      return;
    }
    if (s.entry === null || s.replaceEntry) {
      s.entry = '0.';
      s.replaceEntry = false;
      return;
    }
    if (s.entry.includes('.') || countDigits(s.entry) >= MAX_DIGITS) return;
    s.entry += '.';
  }

  function operator(op) {
    if (s.justEvaluated) {
      s.tokens = [s.entry, op];
      s.entry = null;
      s.expression = '';
      s.justEvaluated = false;
      s.replaceEntry = false;
      return;
    }
    if (s.entry !== null) {
      s.tokens.push(formatNumber(Number(s.entry)), op);
      s.entry = null;
      s.replaceEntry = false;
      return;
    }
    s.tokens[s.tokens.length - 1] = op; // change your mind: swap the operator
  }

  function equals() {
    let tokens = s.tokens.slice();
    if (s.justEvaluated) {
      if (!s.lastOp) return;
      tokens = [s.entry, s.lastOp.op, s.lastOp.operand];
    } else {
      if (s.entry !== null) tokens.push(formatNumber(Number(s.entry)));
      else tokens.pop(); // drop a dangling operator ("5 +" then "=" gives 5)
    }

    try {
      const result = evaluate(toNumbers(tokens));
      const lastOp = tokens.length >= 3
        ? { op: tokens[tokens.length - 2], operand: tokens[tokens.length - 1] }
        : s.lastOp;
      s = initialState();
      s.entry = formatNumber(result);
      s.expression = `${tokensToText(tokens)} =`;
      s.justEvaluated = true;
      s.lastOp = lastOp;
    } catch (error) {
      fail(error, tokens);
    }
  }

  function percent() {
    if (s.justEvaluated) {
      const value = Number(s.entry) / 100;
      s = initialState();
      s.entry = formatNumber(value);
      s.replaceEntry = true;
      return;
    }
    if (s.tokens.length === 0) {
      s.entry = formatNumber(Number(s.entry) / 100);
      s.replaceEntry = true;
      return;
    }
    // With a pending operator: "50 + 10%" means 10% *of 50*; "50 x 10%" means 0.1.
    const op = s.tokens[s.tokens.length - 1];
    let base;
    try {
      base = evaluate(toNumbers(s.tokens.slice(0, -1)));
    } catch (error) {
      fail(error);
      return;
    }
    const current = s.entry === null ? base : Number(s.entry);
    const value = op === '+' || op === '-' ? (base * current) / 100 : current / 100;
    s.entry = formatNumber(value);
    s.replaceEntry = true;
  }

  function backspace() {
    if (s.justEvaluated) return;
    if (s.replaceEntry) {
      s.entry = '0';
      s.replaceEntry = false;
      return;
    }
    if (s.entry === null) {
      s.tokens.pop(); // remove the operator and edit the number before it
      s.entry = s.tokens.pop() ?? '0';
      return;
    }
    s.entry = s.entry.length > 1 ? s.entry.slice(0, -1) : '0';
    if (s.entry === '-') s.entry = '0';
  }

  function dispatch(action) {
    if (action.type === 'clear') {
      s = initialState();
      return getView();
    }
    if (s.error) s = initialState(); // any key recovers from an error
    switch (action.type) {
      case 'digit': digit(action.value); break;
      case 'decimal': decimal(); break;
      case 'operator': operator(action.value); break;
      case 'equals': equals(); break;
      case 'percent': percent(); break;
      case 'delete': backspace(); break;
      default: throw new Error(`Unknown action: ${action.type}`);
    }
    return getView();
  }

  function getView() {
    if (s.error) return { expression: s.expression, value: s.error, isError: true };
    const expression = s.expression || tokensToText(s.tokens);
    const shown = s.entry !== null ? s.entry : s.tokens[s.tokens.length - 2];
    return { expression, value: formatEntry(shown), isError: false };
  }

  return { dispatch, getView };
}
