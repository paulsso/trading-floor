// @ts-check
import { RatioMetric } from '../RatioMetric.js';
import { derived, marketCapFact } from '../inputs.js';

export class PFcf extends RatioMetric {
  id = 'p_fcf';
  label = 'P/FCF';
  /** @type {import('../Metric.js').MetricCategory} */ category = 'assets';
  formula = 'market cap ÷ R12 FCF';
  description = 'Market value relative to free cash flow (operating cash flow minus capex).';
  naWhen = 'FCF ≤ 0';
  pitfalls = 'Working-capital swings make single years noisy.';
  /** @type {[string, string]} */ inputNames = ['market_cap', 'fcf'];
  /** @type {[string, string]} */ inputLabels = ['market cap', 'free cash flow'];
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  numerator(s) {
    return marketCapFact(s);
  }
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  denominator(s) {
    return derived(s, 'fcf');
  }
}
