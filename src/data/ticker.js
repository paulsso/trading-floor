// @ts-check

/**
 * Canonical Nasdaq Stockholm ticker form: upper case, share class separated by
 * a single space. Accepts `volv-b`, `VOLV_B`, `VOLV.B`, `VOLV-B.ST`, ` volv  b `.
 * @param {string} input
 * @returns {string}
 */
export function normalizeTicker(input) {
  return String(input ?? '')
    .trim()
    .replace(/\.ST$/i, '')
    .replace(/[-_.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .toUpperCase();
}
