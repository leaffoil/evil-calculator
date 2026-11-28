import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { evaluate, CalcError } from '../js/engine.js';
import { formatNumber, formatEntry } from '../js/format.js';
import { createCalculator } from '../js/calculator.js';
import { keyToAction } from '../js/keyboard.js';

// ---- helpers ---------------------------------------------------------------

/** Press a sequence like "2+3*4=" and return the final view. */
function press(keys, calc = createCalculator()) {
  let view = calc.getView();
  for (const key of keys) {
    const action = {
      '+': { type: 'operator', value: '+' },
      '-': { type: 'operator', value: '-' },
      '*': { type: 'operator', value: '*' },
      '/': { type: 'operator', value: '/' },
      '=': { type: 'equals' },
      '.': { type: 'decimal' },
      '%': { type: 'percent' },
      '<': { type: 'delete' },
      C: { type: 'clear' },
    }[key] ?? { type: 'digit', value: key };
    view = calc.dispatch(action);
  }
  return view;
}
const value = (keys) => press(keys).value;

// ---- engine ----------------------------------------------------------------

describe('engine', () => {
  test('basic arithmetic', () => {
    assert.equal(evaluate([2, '+', 3]), 5);
    assert.equal(evaluate([9, '-', 4]), 5);
    assert.equal(evaluate([6, '*', 7]), 42);
    assert.equal(evaluate([8, '/', 2]), 4);
  });

  test('operator precedence', () => {
    assert.equal(evaluate([2, '+', 3, '*', 4]), 14);
    assert.equal(evaluate([2, '*', 3, '+', 4]), 10);
    assert.equal(evaluate([10, '-', 6, '/', 2]), 7);
    assert.equal(evaluate([2, '+', 3, '*', 4, '-', 6, '/', 3]), 12);
  });

  test('equal precedence is left to right', () => {
    assert.equal(evaluate([10, '-', 3, '-', 2]), 5);
    assert.equal(evaluate([100, '/', 10, '/', 5]), 2);
  });

  test('floating point noise is removed', () => {
    assert.equal(evaluate([0.1, '+', 0.2]), 0.3);
    assert.equal(evaluate([0.1, '+', 0.2, '-', 0.3]), 0);
    assert.equal(evaluate([1.1, '*', 3]), 3.3);
  });

  test('division by zero throws a CalcError', () => {
    assert.throws(() => evaluate([5, '/', 0]), (e) => e instanceof CalcError && e.code === 'DIV_ZERO');
    assert.throws(() => evaluate([0, '/', 0]), CalcError);
    assert.throws(() => evaluate([1, '+', 5, '/', 0]), CalcError);
  });

  test('overflow throws a CalcError', () => {
    assert.throws(() => evaluate([1e308, '*', 10]), (e) => e.code === 'OVERFLOW');
  });

  test('empty and malformed input', () => {
    assert.equal(evaluate([]), 0);
    assert.throws(() => evaluate([1, '+']));
  });
});

// ---- formatting ------------------------------------------------------------

describe('formatting', () => {
  test('formatNumber', () => {
    assert.equal(formatNumber(0.30000000000000004), '0.3');
    assert.equal(formatNumber(-0), '0');
    assert.equal(formatNumber(1e15), '1e15');
    assert.equal(formatNumber(1.5e-7), '1.5e-7');
    assert.equal(formatNumber(123456), '123456');
  });

  test('formatEntry groups thousands and uses a real minus', () => {
    assert.equal(formatEntry('1234567'), '1,234,567');
    assert.equal(formatEntry('1234.5678'), '1,234.5678');
    assert.equal(formatEntry('-1234'), '\u22121,234');
    assert.equal(formatEntry('5.'), '5.');
    assert.equal(formatEntry('1e15'), '1e15');
  });
});

// ---- calculator state machine ----------------------------------------------

describe('calculator', () => {
  test('starts at zero', () => {
    assert.deepEqual(createCalculator().getView(), { expression: '', value: '0', isError: false });
  });

  test('entering digits and no leading zeros', () => {
    assert.equal(value('123'), '123');
    assert.equal(value('007'), '7');
    assert.equal(value('000'), '0');
  });

  test('basic operations', () => {
    assert.equal(value('2+3='), '5');
    assert.equal(value('9-4='), '5');
    assert.equal(value('6*7='), '42');
    assert.equal(value('8/2='), '4');
  });

  test('precedence', () => {
    assert.equal(value('2+3*4='), '14');
    assert.equal(value('2*3+4='), '10');
  });

  test('chained operations', () => {
    assert.equal(value('1+2+3+4='), '10');
    assert.equal(value('100/4/5='), '5');
  });

  test('decimals', () => {
    assert.equal(value('0.1+0.2='), '0.3');
    assert.equal(value('1.5*2='), '3');
    assert.equal(value('.5'), '0.5');
    assert.equal(value('1..2'), '1.2'); // second dot ignored
  });

  test('thousands separators in display', () => {
    assert.equal(value('1234567'), '1,234,567');
    assert.equal(value('1000*1000='), '1,000,000');
  });

  test('digit limit', () => {
    assert.equal(value('1234567890123456789').replace(/,/g, ''), '123456789012345');
  });

  test('expression line shows progress', () => {
    assert.equal(press('2+3*').expression, '2 + 3 \u00d7');
    assert.equal(press('2+3=').expression, '2 + 3 =');
  });

  test('operator shown value is last number', () => {
    assert.equal(press('7+').value, '7');
  });

  test('changing your mind replaces the operator', () => {
    assert.equal(value('5+*3='), '15');
    assert.equal(value('5-+3='), '8');
  });

  test('leading operator uses zero', () => {
    assert.equal(value('-5='), '-5'.replace('-', '\u2212'));
    assert.equal(value('+5='), '5');
  });

  test('typing after equals starts fresh; operator continues', () => {
    assert.equal(value('2+3=7'), '7');
    assert.equal(value('2+3=*4='), '20');
  });

  test('repeated equals repeats the last operation', () => {
    assert.equal(value('2+3=='), '8');
    assert.equal(value('2+3==='), '11');
    assert.equal(value('2*3=='), '18');
  });

  test('equals with a dangling operator drops it', () => {
    assert.equal(value('5+='), '5');
  });

  test('equals on a single number', () => {
    assert.equal(value('5='), '5');
    assert.equal(value('5.='), '5');
  });

  test('negative results', () => {
    assert.equal(value('3-5='), '\u22122');
    assert.equal(value('3-5=+10='), '8');
  });

  test('division by zero shows a clear error and recovers', () => {
    const view = press('5/0=');
    assert.equal(view.isError, true);
    assert.equal(view.value, "Can't divide by zero");
    assert.equal(view.expression, '5 \u00f7 0 =');

    const calc = createCalculator();
    press('5/0=', calc);
    assert.equal(press('7', calc).value, '7');
    assert.equal(press('+4=', calc).value, '11'); // continues from the typed 7

    const calc2 = createCalculator();
    press('5/0=', calc2);
    assert.equal(press('C', calc2).value, '0');
  });

  test('0/0 is also an error', () => {
    assert.equal(press('0/0=').isError, true);
  });

  test('operator keys recover from an error', () => {
    const calc = createCalculator();
    press('5/0=', calc);
    assert.equal(press('+3=', calc).value, '3');
  });

  test('overflow shows an error', () => {
    const calc = createCalculator();
    let view = press('999999999999999*999999999999999=', calc);
    for (let i = 0; i < 40 && !view.isError; i++) view = press('=', calc); // repeat the multiply
    assert.equal(view.isError, true);
    assert.equal(view.value, 'Number too large');
  });

  test('all clear', () => {
    assert.deepEqual(press('12+34C'), { expression: '', value: '0', isError: false });
  });

  describe('delete', () => {
    test('removes the last digit', () => {
      assert.equal(value('123<'), '12');
      assert.equal(value('1<'), '0');
      assert.equal(value('0<'), '0');
    });
    test('removes a decimal point', () => {
      assert.equal(value('1.<'), '1');
      assert.equal(value('0.5<<'), '0');
    });
    test('after an operator it undoes the operator', () => {
      assert.equal(press('12+<').value, '12');
      assert.equal(value('12+<3='), '123');
    });
    test('does nothing after equals', () => {
      assert.equal(value('2+3=<'), '5');
    });
  });

  describe('percent', () => {
    test('alone divides by 100', () => {
      assert.equal(value('50%'), '0.5');
      assert.equal(value('5%'), '0.05');
    });
    test('addition and subtraction use a percentage of the left side', () => {
      assert.equal(value('50+10%='), '55');
      assert.equal(value('200-10%='), '180');
    });
    test('multiplication and division use plain hundredths', () => {
      assert.equal(value('50*10%='), '5');
      assert.equal(value('50/50%='), '100');
    });
    test('uses the whole left side with precedence', () => {
      assert.equal(value('2*3+50%='), '9');
    });
    test('after an operator uses the left value', () => {
      assert.equal(value('50+%='), '75');
    });
    test('after equals', () => {
      assert.equal(value('50=%'), '0.5');
    });
    test('typing after percent starts a new number', () => {
      assert.equal(value('50%7'), '7');
    });
  });
});

// ---- keyboard --------------------------------------------------------------

describe('keyboard', () => {
  const key = (k, extra = {}) => keyToAction({ key: k, ...extra });

  test('digits and decimal', () => {
    assert.deepEqual(key('7'), { type: 'digit', value: '7' });
    assert.deepEqual(key('.'), { type: 'decimal' });
    assert.deepEqual(key(','), { type: 'decimal' });
  });
  test('operators', () => {
    assert.deepEqual(key('+'), { type: 'operator', value: '+' });
    assert.deepEqual(key('-'), { type: 'operator', value: '-' });
    assert.deepEqual(key('*'), { type: 'operator', value: '*' });
    assert.deepEqual(key('x'), { type: 'operator', value: '*' });
    assert.deepEqual(key('/'), { type: 'operator', value: '/' });
  });
  test('equals, delete, clear, percent', () => {
    assert.deepEqual(key('Enter'), { type: 'equals' });
    assert.deepEqual(key('='), { type: 'equals' });
    assert.deepEqual(key('Backspace'), { type: 'delete' });
    assert.deepEqual(key('Escape'), { type: 'clear' });
    assert.deepEqual(key('c'), { type: 'clear' });
    assert.deepEqual(key('%'), { type: 'percent' });
  });
  test('ignores unrelated keys and shortcuts', () => {
    assert.equal(key('a'), null);
    assert.equal(key('Tab'), null);
    assert.equal(key(' '), null);
    assert.equal(key('c', { ctrlKey: true }), null);
    assert.equal(key('r', { metaKey: true }), null);
  });
});
