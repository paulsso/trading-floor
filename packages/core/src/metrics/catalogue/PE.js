// @ts-check
import { RatioMetric } from '../RatioMetric.js';
import { priceFact, r12 } from '../inputs.js';

export class PE extends RatioMetric {
  id = 'pe';
  label = 'P/E (R12)';
  /** @type {import('../Metric.js').MetricCategory} */ category = 'earnings';
  formula = 'price ÷ R12 EPS';
  description = 'How many years of current earnings the share price pays for.';
  naWhen = 'R12 EPS ≤ 0';
  pitfalls = 'One-off gains and peak-cycle earnings make P/E look cheap.';
  /** @type {[string, string]} */ inputNames = ['price', 'eps_basic'];
  /** @type {[string, string]} */ inputLabels = ['price', 'earnings'];
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  numerator(s) {
    return priceFact(s);
  }
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  denominator(s) {
    return r12(s, 'eps_basic');
  }
}
