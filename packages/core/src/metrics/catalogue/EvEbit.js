// @ts-check
import { RatioMetric } from '../RatioMetric.js';
import { enterpriseValue, r12 } from '../inputs.js';

export class EvEbit extends RatioMetric {
  id = 'ev_ebit';
  label = 'EV/EBIT';
  /** @type {import('../Metric.js').MetricCategory} */ category = 'enterprise';
  formula = 'EV ÷ R12 EBIT';
  description = 'Whole-company value relative to operating profit.';
  naWhen = 'EBIT ≤ 0';
  pitfalls = 'Captive finance arms inflate net debt and therefore EV.';
  /** @type {[string, string]} */ inputNames = ['enterprise_value', 'ebit'];
  /** @type {[string, string]} */ inputLabels = ['enterprise value', 'EBIT'];
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  numerator(s) {
    return enterpriseValue(s);
  }
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  denominator(s) {
    return r12(s, 'ebit');
  }
}
