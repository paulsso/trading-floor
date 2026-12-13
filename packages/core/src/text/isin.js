// @ts-check

const ISIN_SHAPE = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;

/**
 * Validates an ISIN (ISO 6166): two-letter country code, nine alphanumerics
 * and a Luhn check digit computed over the letters expanded to numbers
 * (A = 10 … Z = 35).
 * @param {string} value
 * @returns {boolean}
 */
export function isValidIsin(value) {
  if (typeof value !== 'string' || !ISIN_SHAPE.test(value)) return false;
  const digits = [...value].map((ch) => (ch >= 'A' ? String(ch.charCodeAt(0) - 55) : ch)).join('');
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}
