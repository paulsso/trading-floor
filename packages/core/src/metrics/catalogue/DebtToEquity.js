// @ts-check
import { RatioMetric } from '../RatioMetric.js';
import { derived, latest } from '../inputs.js';

export class DebtToEquity extends RatioMetric {
  id = 'debt_equity';
  label = 'Debt/Equity';
  /** @type {import('../Metric.js').MetricCategory} */ category = 'quality';
  /** @type {import('../Metric.js').MetricDirection} */ direction = 'lowerIsBetter';
  /** @type {import('../Metric.js').MetricFormat} */ format = 'ratio';
  formula = 'total debt ÷ total equity';
  description = 'Gross borrowings (including leases) relative to equity.';
  naWhen = 'equity ≤ 0';
  pitfalls = 'Banks and captive-finance arms carry high debt by design.';
  /** @type {[string, string]} */ inputNames = ['total_debt', 'total_equity'];
  /** @type {[string, string]} */ inputLabels = ['total debt', 'equity'];
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  numerator(s) {
    return derived(s, 'total_debt');
  }
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  denominator(s) {
    return latest(s, 'total_equity');
  }
}
