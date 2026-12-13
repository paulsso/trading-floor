// @ts-check
import { RatioMetric } from '../RatioMetric.js';
import { derived } from '../inputs.js';

export class NetDebtToEbitda extends RatioMetric {
  id = 'net_debt_ebitda';
  label = 'Net debt/EBITDA';
  /** @type {import('../Metric.js').MetricCategory} */ category = 'quality';
  /** @type {import('../Metric.js').MetricDirection} */ direction = 'lowerIsBetter';
  /** @type {import('../Metric.js').MetricFormat} */ format = 'ratio';
  formula = 'net debt ÷ R12 EBITDA';
  description = 'Years of operating earnings needed to repay net debt.';
  naWhen = 'EBITDA ≤ 0 or depreciation not reported';
  pitfalls = 'Leases count as debt under IFRS 16.';
  /** @type {[string, string]} */ inputNames = ['net_debt', 'ebitda'];
  /** @type {[string, string]} */ inputLabels = ['net debt', 'EBITDA'];
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  numerator(s) {
    return derived(s, 'net_debt');
  }
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  denominator(s) {
    return derived(s, 'ebitda');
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
