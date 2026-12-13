// @ts-check
import { derivedFact, MISSING } from '../../facts/factValue.js';
import { isFiniteNumber } from '../../math/safe.js';
import { RatioMetric } from '../RatioMetric.js';
import { latest, priceFact, r12 } from '../inputs.js';

/** Real-estate profile metric (spec §4.6): price ÷ earnings from property management per share. */
export class PPme extends RatioMetric {
  id = 'p_pme';
  label = 'P/Property mgmt earnings';
  /** @type {import('../Metric.js').MetricCategory} */ category = 'sector';
  formula = 'price ÷ (R12 earnings from property management ÷ shares)';
  description =
    'Real-estate earnings multiple that excludes unrealized value changes (förvaltningsresultat).';
  naWhen = 'no earnings-from-property-management fact, or it is ≤ 0';
  pitfalls = 'Definitions differ slightly between companies.';
  /** @type {[string, string]} */ inputNames = ['price', 'pme_per_share'];
  /** @type {[string, string]} */ inputLabels = ['price', 'earnings from property management'];
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  numerator(s) {
    return priceFact(s);
  }
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  denominator(s) {
    const pme = r12(s, 'property_mgmt_earnings');
    const shares = latest(s, 'shares_outstanding');
    if (!isFiniteNumber(pme.value) || !isFiniteNumber(shares.value) || shares.value <= 0) return MISSING;
    return derivedFact(pme.value / shares.value, [pme, shares]);
  }
}
