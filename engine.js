// Pure arithmetic engine. No DOM, no state.
// Tokens are an alternating list: number, operator, number, ... where
// operators are '+', '-', '*' or '/'.

export class CalcError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'CalcError';
    this.code = code;
  }
}

const PRECISION = 15;
const PRECEDENCE = { '+': 1, '-': 1, '*': 2, '/': 2 };

export const OPERATORS = Object.keys(PRECEDENCE);

/** Round away binary floating point noise (0.1 + 0.2 -> 0.3). */
export function round(n) {
  return Number(n.toPrecision(PRECISION));
}

function applyOperator(op, a, b) {
  switch (op) {
    case '+': return a + b;
    case '-': return a - b;
    case '*': return a * b;
    case '/':
      if (b === 0) throw new CalcError("Can't divide by zero", 'DIV_ZERO');
      return a / b;
    default: throw new Error(`Unknown operator: ${op}`);
  }
}

function checked(n) {
  if (!Number.isFinite(n)) throw new CalcError('Number too large', 'OVERFLOW');
  return n;
}

/**
 * Evaluate a token list with standard operator precedence (shunting-yard).
 * Every intermediate result is rounded so chains like 0.1 + 0.2 - 0.3 give 0.
 */
export function evaluate(tokens) {
  if (tokens.length === 0) return 0;
  if (tokens.length % 2 === 0) throw new Error('Expression ends with an operator');

  const values = [];
  const ops = [];
  const reduce = () => {
    const op = ops.pop();
    const b = values.pop();
    const a = values.pop();
    values.push(checked(round(applyOperator(op, a, b))));
  };

  tokens.forEach((token, i) => {
    if (i % 2 === 0) {
      if (typeof token !== 'number' || !Number.isFinite(token)) {
        throw new Error(`Expected a number at position ${i}`);
      }
      values.push(token);
    } else {
      if (!(token in PRECEDENCE)) throw new Error(`Unknown operator: ${token}`);
      while (ops.length && PRECEDENCE[ops[ops.length - 1]] >= PRECEDENCE[token]) reduce();
      ops.push(token);
    }
  });
  while (ops.length) reduce();
  return values[0];
}
