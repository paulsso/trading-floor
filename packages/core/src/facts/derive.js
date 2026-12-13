// @ts-check
import { clamp, isFiniteNumber } from '../math/safe.js';
import { derivedFact, fact, valueOf, MISSING } from './factValue.js';

/** @typedef {import('./factValue.js').FactValue} FactValue */

/**
 * @typedef {Object} DeriveOptions
 * @property {boolean} includeLeasesInDebt   INCLUDE_LEASES_IN_DEBT (IFRS 16 default true)
 * @property {number} fallbackTaxRate        SWEDISH_TAX_RATE, used when profit before tax ≤ 0
 * @property {number} maxTaxRate             upper clamp for the effective tax rate
 */

/**
 * Derived concepts from spec §3.4. Pure; each result is a FactValue whose
 * factIds list its inputs (the derivation chain).
 *
 * @param {{ flows: Record<string, FactValue>, instants: Record<string, FactValue> }} facts
 *   flows = income/cash-flow concepts for the period; instants = balance-sheet concepts at its end
 * @param {DeriveOptions} options
 * @returns {{ derived: Record<string, FactValue>, warnings: string[] }}
 */
export function deriveConcepts({ flows, instants }, options) {
  /** @type {string[]} */
  const warnings = [];
  const f = (/** @type {string} */ k) => flows[k] ?? MISSING;
  const i = (/** @type {string} */ k) => instants[k] ?? MISSING;

  // total_debt = borrowings (+ leases under IFRS 16)
  const borrowingParts = [i('borrowings_current'), i('borrowings_noncurrent')];
  let totalDebt = MISSING;
  if (borrowingParts.some((p) => valueOf(p) !== null)) {
    const parts = borrowingParts.filter((p) => valueOf(p) !== null);
    let sum = parts.reduce((acc, p) => acc + /** @type {number} */ (valueOf(p)), 0);
    if (options.includeLeasesInDebt) {
      const leases = leaseLiabilities(instants);
      if (leases) {
        parts.push(...leases.inputs);
        sum += leases.value;
      } else {
        warnings.push('Lease liabilities not reported; total debt excludes leases.');
      }
    }
    totalDebt = derivedFact(sum, parts);
  }

  const cash = i('cash');
  const netDebt =
    valueOf(totalDebt) !== null && valueOf(cash) !== null
      ? derivedFact(/** @type {number} */ (valueOf(totalDebt)) - /** @type {number} */ (valueOf(cash)), [
          totalDebt,
          cash,
        ])
      : MISSING;

  // fcf = cfo − capex_ppe − capex_intangibles (capex stored as positive outflows)
  const cfo = f('cfo');
  const capexPpe = f('capex_ppe');
  const capexIntangibles = f('capex_intangibles');
  let fcf = MISSING;
  if (valueOf(cfo) !== null && valueOf(capexPpe) !== null) {
    const intangibles = valueOf(capexIntangibles);
    const value =
      /** @type {number} */ (valueOf(cfo)) -
      Math.abs(/** @type {number} */ (valueOf(capexPpe))) -
      Math.abs(intangibles ?? 0);
    fcf = derivedFact(value, intangibles === null ? [cfo, capexPpe] : [cfo, capexPpe, capexIntangibles]);
  }

  const ebit = f('ebit');
  const da = f('depreciation_amortisation');
  const ebitda =
    valueOf(ebit) !== null && valueOf(da) !== null
      ? derivedFact(/** @type {number} */ (valueOf(ebit)) + Math.abs(/** @type {number} */ (valueOf(da))), [
          ebit,
          da,
        ])
      : MISSING;

  // tax_rate = income_tax ÷ profit_before_tax, clamped; statutory fallback when PBT ≤ 0
  const pbt = f('profit_before_tax');
  const tax = f('income_tax');
  let taxRate = MISSING;
  const pbtValue = valueOf(pbt);
  const taxValue = valueOf(tax);
  if (pbtValue !== null && pbtValue > 0 && taxValue !== null) {
    taxRate = derivedFact(clamp(Math.abs(taxValue) / pbtValue, 0, options.maxTaxRate), [tax, pbt]);
  } else if (pbtValue !== null) {
    taxRate = { ...fact(options.fallbackTaxRate, [], 'derived', 1), factIds: [...pbt.factIds] };
    warnings.push(`Profit before tax ≤ 0; tax rate falls back to the statutory ${options.fallbackTaxRate}.`);
  }

  const nopat =
    valueOf(ebit) !== null && valueOf(taxRate) !== null
      ? derivedFact(/** @type {number} */ (valueOf(ebit)) * (1 - /** @type {number} */ (valueOf(taxRate))), [
          ebit,
          taxRate,
        ])
      : MISSING;

  const equity = i('total_equity');
  const investedCapital =
    valueOf(equity) !== null && valueOf(netDebt) !== null
      ? derivedFact(/** @type {number} */ (valueOf(equity)) + /** @type {number} */ (valueOf(netDebt)), [
          equity,
          netDebt,
        ])
      : MISSING;

  const equityOwners = i('equity_owners');
  const shares = i('shares_outstanding');
  const sharesValue = valueOf(shares);
  const bvps =
    valueOf(equityOwners) !== null && sharesValue !== null && sharesValue > 0
      ? derivedFact(/** @type {number} */ (valueOf(equityOwners)) / sharesValue, [equityOwners, shares])
      : MISSING;

  return {
    derived: {
      total_debt: totalDebt,
      net_debt: netDebt,
      fcf,
      ebitda,
      tax_rate: taxRate,
      nopat,
      invested_capital: investedCapital,
      book_value_per_share: bvps,
    },
    warnings,
  };
}

/**
 * @param {Record<string, FactValue>} instants
 * @returns {{ value: number, inputs: FactValue[] } | null}
 */
function leaseLiabilities(instants) {
  const total = instants.lease_liabilities;
  if (total && isFiniteNumber(total.value)) return { value: total.value, inputs: [total] };
  const parts = [instants.lease_liabilities_current, instants.lease_liabilities_noncurrent].filter(
    (p) => p && isFiniteNumber(p.value),
  );
  if (!parts.length) return null;
  return {
    value: parts.reduce((acc, p) => acc + /** @type {number} */ (p.value), 0),
    inputs: /** @type {FactValue[]} */ (parts),
  };
}
