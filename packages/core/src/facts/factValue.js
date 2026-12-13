// @ts-check
import { isFiniteNumber } from '../math/safe.js';

/**
 * A number with its provenance (spec §4.2).
 * @typedef {{ value: number|null, factIds: string[], method: string, confidence: number }} FactValue
 */

/** @type {FactValue} */
export const MISSING = Object.freeze({ value: null, factIds: [], method: 'missing', confidence: 0 });

/**
 * @param {number|null|undefined} value
 * @param {string[]} [factIds]
 * @param {string} [method]
 * @param {number} [confidence]
 * @returns {FactValue}
 */
export function fact(value, factIds = [], method = 'derived', confidence = 1) {
  return { value: isFiniteNumber(value) ? value : null, factIds, method, confidence };
}

/**
 * A derived FactValue computed from inputs: fact ids are unioned and the
 * confidence is the weakest input's.
 * @param {number|null} value
 * @param {FactValue[]} inputs
 * @returns {FactValue}
 */
export function derivedFact(value, inputs) {
  const ids = [...new Set(inputs.flatMap((i) => i.factIds))];
  const confidence = inputs.length ? Math.min(...inputs.map((i) => i.confidence)) : 1;
  return fact(value, ids, 'derived', confidence);
}

/**
 * @param {FactValue|undefined|null} f
 * @returns {number|null}
 */
export function valueOf(f) {
  return f && isFiniteNumber(f.value) ? f.value : null;
}
