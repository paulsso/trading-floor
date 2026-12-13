// @ts-check
import { RatioMetric } from '../RatioMetric.js';
import { enterpriseValue, r12 } from '../inputs.js';

export class EvSales extends RatioMetric {
  id = 'ev_sales';
  label = 'EV/Sales';
  /** @type {import('../Metric.js').MetricCategory} */ category = 'enterprise';
  formula = 'EV ÷ R12 revenue';
  description = 'Whole-company value per krona of revenue.';
  naWhen = 'revenue ≤ 0';
  pitfalls = 'Says nothing about margins; compare only within an industry.';
  /** @type {[string, string]} */ inputNames = ['enterprise_value', 'revenue'];
  /** @type {[string, string]} */ inputLabels = ['enterprise value', 'revenue'];
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  numerator(s) {
    return enterpriseValue(s);
  }
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  denominator(s) {
    return r12(s, 'revenue');
  }
}
