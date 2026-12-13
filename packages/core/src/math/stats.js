// @ts-check
import { isFiniteNumber } from './safe.js';

/** @param {Array<number|null|undefined>} values @returns {number[]} */
export function finite(values) {
  return values.filter(isFiniteNumber);
}

/** @param {Array<number|null|undefined>} values @returns {number|null} */
export function mean(values) {
  const v = finite(values);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

/** @param {Array<number|null|undefined>} values @returns {number|null} */
export function median(values) {
  const v = finite(values).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

/**
 * Population standard deviation.
 * @param {Array<number|null|undefined>} values
 * @returns {number|null}
 */
export function stdDev(values) {
  const v = finite(values);
  const m = mean(v);
  if (m === null) return null;
  return Math.sqrt(v.reduce((acc, x) => acc + (x - m) ** 2, 0) / v.length);
}

/**
 * The p-th percentile (0–100) with linear interpolation between ranks.
 * @param {Array<number|null|undefined>} values
 * @param {number} p
 * @returns {number|null}
 */
export function percentile(values, p) {
  const v = finite(values).sort((a, b) => a - b);
  if (!v.length) return null;
  const rank = (Math.min(100, Math.max(0, p)) / 100) * (v.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  return v[lo] + (v[hi] - v[lo]) * (rank - lo);
}

/**
 * Where `x` sits within `values` (which should include x itself), 0–100.
 * Values below count fully, ties count half; the lowest value maps to 0 and
 * the highest to 100.
 * @param {Array<number|null|undefined>} values
 * @param {number} x
 * @returns {number|null}
 */
export function percentileRank(values, x) {
  const v = finite(values);
  if (v.length < 2 || !isFiniteNumber(x)) return null;
  const below = v.filter((y) => y < x).length;
  const equal = v.filter((y) => y === x).length;
  return ((below + Math.max(0, equal - 1) / 2) / (v.length - 1)) * 100;
}

/**
 * Compound annual growth rate; null unless both ends are positive.
 * @param {number|null|undefined} first
 * @param {number|null|undefined} last
 * @param {number} years
 * @returns {number|null}
 */
export function cagr(first, last, years) {
  if (!isFiniteNumber(first) || !isFiniteNumber(last) || first <= 0 || last <= 0 || years <= 0) return null;
  return Math.pow(last / first, 1 / years) - 1;
}
