// @ts-check
import { RatioMetric } from '../RatioMetric.js';
import { derived } from '../inputs.js';

export class ROIC extends RatioMetric {
  id = 'roic';
  label = 'ROIC';
  /** @type {import('../Metric.js').MetricCategory} */ category = 'quality';
  /** @type {import('../Metric.js').MetricDirection} */ direction = 'higherIsBetter';
  /** @type {import('../Metric.js').MetricFormat} */ format = 'percent';
  formula = 'NOPAT ÷ invested capital';
  description = 'After-tax operating profit on all capital, equity and net debt.';
  naWhen = 'invested capital ≤ 0';
  pitfalls = 'Large net cash shrinks invested capital and inflates ROIC.';
  /** @type {[string, string]} */ inputNames = ['nopat', 'invested_capital'];
  /** @type {[string, string]} */ inputLabels = ['NOPAT', 'invested capital'];
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  numerator(s) {
    return derived(s, 'nopat');
  }
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  denominator(s) {
    return derived(s, 'invested_capital');
  }
}
