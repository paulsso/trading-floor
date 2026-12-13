// @ts-check
import { RatioMetric } from '../RatioMetric.js';
import { derived, latest } from '../inputs.js';

export class NetDebtToEquity extends RatioMetric {
  id = 'net_debt_equity';
  label = 'Net debt/Equity';
  /** @type {import('../Metric.js').MetricCategory} */ category = 'quality';
  /** @type {import('../Metric.js').MetricDirection} */ direction = 'lowerIsBetter';
  /** @type {import('../Metric.js').MetricFormat} */ format = 'ratio';
  formula = 'net debt ÷ total equity';
  description = 'Borrowings minus cash relative to equity; negative means net cash.';
  naWhen = 'equity ≤ 0';
  pitfalls = 'Seasonal cash balances move it around.';
  /** @type {[string, string]} */ inputNames = ['net_debt', 'total_equity'];
  /** @type {[string, string]} */ inputLabels = ['net debt', 'equity'];
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  numerator(s) {
    return derived(s, 'net_debt');
  }
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  denominator(s) {
    return latest(s, 'total_equity');
  }
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  compute(s) {
    const result = super.compute(s);
    if (result.status === 'ok' && /** @type {number} */ (result.value) < 0) {
      return { ...result, warnings: ['net cash'] };
    }
    return result;
  }
}
