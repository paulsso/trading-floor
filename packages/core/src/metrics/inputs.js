// @ts-check
import { derivedFact, fact, valueOf, MISSING } from '../facts/factValue.js';

/** @typedef {import('../analysis/types.js').FinancialSnapshot} FinancialSnapshot */
/** @typedef {import('../facts/factValue.js').FactValue} FactValue */

/** The selected class's last close as a FactValue. @param {FinancialSnapshot} s */
export function priceFact(s) {
  return fact(s.price, [`price:${s.instrumentId}:${s.priceDate}`], 'price', 1);
}

/** @param {FinancialSnapshot} s */
export function marketCapFact(s) {
  return fact(s.marketCap, [`mcap:${s.entityId}:${s.priceDate}`], 'price', 1);
}

/** @param {FinancialSnapshot} s @param {string} concept */
export function r12(s, concept) {
  return s.r12?.[concept] ?? MISSING;
}

/** @param {FinancialSnapshot} s @param {string} concept */
export function latest(s, concept) {
  return s.latest?.[concept] ?? MISSING;
}

/** @param {FinancialSnapshot} s @param {string} concept */
export function derived(s, concept) {
  return s.derived?.[concept] ?? MISSING;
}

/**
 * EV = market cap + net debt (spec §4.4).
 * @param {FinancialSnapshot} s
 * @returns {FactValue}
 */
export function enterpriseValue(s) {
  const mcap = marketCapFact(s);
  const netDebt = derived(s, 'net_debt');
  const a = valueOf(mcap);
  const b = valueOf(netDebt);
  return a === null || b === null ? MISSING : derivedFact(a + b, [mcap, netDebt]);
}
