// @ts-check
import { RatioMetric } from '../RatioMetric.js';
import { marketCapFact, r12 } from '../inputs.js';

export class PS extends RatioMetric {
  id = 'ps';
  label = 'P/S';
  /** @type {import('../Metric.js').MetricCategory} */ category = 'assets';
  formula = 'market cap ÷ R12 revenue';
  description = 'Market value per krona of revenue.';
  naWhen = 'revenue ≤ 0';
  pitfalls = 'Ignores debt and margins.';
  /** @type {[string, string]} */ inputNames = ['market_cap', 'revenue'];
  /** @type {[string, string]} */ inputLabels = ['market cap', 'revenue'];
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  numerator(s) {
    return marketCapFact(s);
  }
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  denominator(s) {
    return r12(s, 'revenue');
  }
}
