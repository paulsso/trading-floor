// @ts-check
import { RatioMetric } from '../RatioMetric.js';
import { r12 } from '../inputs.js';

export class NetMargin extends RatioMetric {
  id = 'net_margin';
  label = 'Net margin';
  /** @type {import('../Metric.js').MetricCategory} */ category = 'quality';
  /** @type {import('../Metric.js').MetricDirection} */ direction = 'higherIsBetter';
  /** @type {import('../Metric.js').MetricFormat} */ format = 'percent';
  formula = 'R12 net income ÷ R12 revenue';
  description = 'Share of revenue left as profit for shareholders.';
  naWhen = 'revenue ≤ 0';
  pitfalls = 'One-off items swing it; compare within an industry.';
  /** @type {[string, string]} */ inputNames = ['net_income_owners', 'revenue'];
  /** @type {[string, string]} */ inputLabels = ['net income', 'revenue'];
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  numerator(s) {
    return r12(s, 'net_income_owners');
  }
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  denominator(s) {
    return r12(s, 'revenue');
  }
}
