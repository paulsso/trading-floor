// @ts-check
import { YieldMetric } from '../YieldMetric.js';
import { priceFact, r12 } from '../inputs.js';

export class EarningsYield extends YieldMetric {
  id = 'earnings_yield';
  label = 'Earnings yield';
  /** @type {import('../Metric.js').MetricCategory} */ category = 'earnings';
  formula = 'R12 EPS ÷ price';
  description = 'Earnings per krona invested; the inverse of P/E.';
  naWhen = 'price missing (negative earnings are shown and flagged)';
  pitfalls = 'Compare with bond yields only with care: earnings are not cash.';
  /** @type {[string, string]} */ inputNames = ['eps_basic', 'price'];
  /** @type {[string, string]} */ inputLabels = ['earnings', 'price'];
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  numerator(s) {
    return r12(s, 'eps_basic');
  }
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  denominator(s) {
    return priceFact(s);
  }
}
