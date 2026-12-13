// @ts-check
import { RatioMetric } from '../RatioMetric.js';
import { derived, enterpriseValue } from '../inputs.js';

export class EvEbitda extends RatioMetric {
  id = 'ev_ebitda';
  label = 'EV/EBITDA';
  /** @type {import('../Metric.js').MetricCategory} */ category = 'enterprise';
  formula = 'EV ÷ R12 EBITDA';
  description = 'Whole-company value relative to operating earnings before depreciation.';
  naWhen = 'EBITDA ≤ 0 or depreciation not reported';
  pitfalls = 'Ignores capital intensity: heavy capex businesses look cheap.';
  /** @type {[string, string]} */ inputNames = ['enterprise_value', 'ebitda'];
  /** @type {[string, string]} */ inputLabels = ['enterprise value', 'EBITDA'];
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  numerator(s) {
    return enterpriseValue(s);
  }
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  denominator(s) {
    return derived(s, 'ebitda');
  }
}
