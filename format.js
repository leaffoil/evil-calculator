// Number-to-text helpers for the display.
import { round } from './engine.js';

export const OPERATOR_SYMBOLS = { '+': '+', '-': '\u2212', '*': '\u00d7', '/': '\u00f7' };

/** Convert a computed number into a compact, canonical string ("0.3", "1e-7"). */
export function formatNumber(n) {
  const r = round(n);
  if (r === 0) return '0';
  const abs = Math.abs(r);
  if (abs >= 1e15 || abs < 1e-6) {
    const [mantissa, exponent] = r.toExponential(8).split('e');
    const trimmed = mantissa.includes('.') ? mantissa.replace(/0+$/, '').replace(/\.$/, '') : mantissa;
    return `${trimmed}e${Number(exponent)}`;
  }
  return String(r);
}

/** Make a number string display-friendly: thousands separators and a true minus sign. */
export function formatEntry(str) {
  const negative = str.startsWith('-');
  const body = negative ? str.slice(1) : str;
  const sign = negative ? '\u2212' : '';
  if (/e/i.test(body)) return sign + body;
  const [integer, fraction] = body.split('.');
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return sign + grouped + (fraction !== undefined ? `.${fraction}` : '');
}
