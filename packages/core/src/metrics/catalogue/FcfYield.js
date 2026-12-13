// @ts-check
import { YieldMetric } from '../YieldMetric.js';
import { derived, marketCapFact } from '../inputs.js';

export class FcfYield extends YieldMetric {
  id = 'fcf_yield';
  label = 'FCF yield';
  /** @type {import('../Metric.js').MetricCategory} */ category = 'assets';
  formula = 'R12 FCF ÷ market cap';
  description = 'Free cash flow per krona of market value.';
  naWhen = 'market cap missing (negative FCF is shown and flagged)';
  pitfalls = 'Working-capital swings make single years noisy.';
  /** @type {[string, string]} */ inputNames = ['fcf', 'market_cap'];
  /** @type {[string, string]} */ inputLabels = ['free cash flow', 'market cap'];
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  numerator(s) {
    return derived(s, 'fcf');
  }
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  denominator(s) {
    return marketCapFact(s);
  }
}
