// @ts-check
import { RatioMetric } from '../RatioMetric.js';
import { derived, priceFact } from '../inputs.js';

export class PB extends RatioMetric {
  id = 'pb';
  label = 'P/B';
  /** @type {import('../Metric.js').MetricCategory} */ category = 'assets';
  formula = 'price ÷ book value per share';
  description = 'Share price relative to accounting equity per share.';
  naWhen = 'book value per share ≤ 0';
  pitfalls = 'Book value understates intangible-heavy businesses.';
  /** @type {[string, string]} */ inputNames = ['price', 'book_value_per_share'];
  /** @type {[string, string]} */ inputLabels = ['price', 'book value per share'];
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  numerator(s) {
    return priceFact(s);
  }
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  denominator(s) {
    return derived(s, 'book_value_per_share');
  }
}
