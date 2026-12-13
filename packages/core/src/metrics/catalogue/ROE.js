// @ts-check
import { RatioMetric } from '../RatioMetric.js';
import { latest, r12 } from '../inputs.js';

export class ROE extends RatioMetric {
  id = 'roe';
  label = 'ROE';
  /** @type {import('../Metric.js').MetricCategory} */ category = 'quality';
  /** @type {import('../Metric.js').MetricDirection} */ direction = 'higherIsBetter';
  /** @type {import('../Metric.js').MetricFormat} */ format = 'percent';
  formula = 'R12 net income to owners ÷ equity to owners';
  description = 'Profit generated on shareholders’ equity.';
  naWhen = 'equity ≤ 0';
  pitfalls = 'High leverage inflates ROE.';
  /** @type {[string, string]} */ inputNames = ['net_income_owners', 'equity_owners'];
  /** @type {[string, string]} */ inputLabels = ['net income', 'equity'];
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  numerator(s) {
    return r12(s, 'net_income_owners');
  }
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  denominator(s) {
    return latest(s, 'equity_owners');
  }
}
