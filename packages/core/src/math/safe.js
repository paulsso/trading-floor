// @ts-check

/**
 * @param {unknown} x
 * @returns {x is number}
 */
export function isFiniteNumber(x) {
  return typeof x === 'number' && Number.isFinite(x);
}

/**
 * a ÷ b, or null when either side is missing/non-finite or b is zero.
 * @param {number|null|undefined} a
 * @param {number|null|undefined} b
 * @returns {number|null}
 */
export function safeDivide(a, b) {
  if (!isFiniteNumber(a) || !isFiniteNumber(b) || b === 0) return null;
  const q = a / b;
  return Number.isFinite(q) ? q : null;
}

/**
 * @param {number} x
 * @param {number} lo
 * @param {number} hi
 */
export function clamp(x, lo, hi) {
  return Math.min(hi, Math.max(lo, x));
}
