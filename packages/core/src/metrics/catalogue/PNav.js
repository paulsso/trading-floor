// @ts-check
import { RatioMetric } from '../RatioMetric.js';
import { latest, priceFact } from '../inputs.js';

export class PNav extends RatioMetric {
  id = 'p_nav';
  label = 'P/NAV';
  /** @type {import('../Metric.js').MetricCategory} */ category = 'sector';
  formula = 'price ÷ NAV per share';
  description = 'Share price relative to reported net asset value per share.';
  naWhen = 'no NAV fact';
  pitfalls = 'NAV for unlisted holdings is an estimate and is reported with a lag.';
  /** @type {[string, string]} */ inputNames = ['price', 'nav_per_share'];
  /** @type {[string, string]} */ inputLabels = ['price', 'NAV per share'];
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  numerator(s) {
    return priceFact(s);
  }
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  denominator(s) {
    return latest(s, 'nav_per_share');
  }
}
