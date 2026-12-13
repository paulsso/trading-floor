// @ts-check
import { isFiniteNumber } from '../../math/safe.js';
import { YieldMetric } from '../YieldMetric.js';
import { priceFact, r12 } from '../inputs.js';

export class DividendYield extends YieldMetric {
  id = 'dividend_yield';
  label = 'Dividend yield';
  /** @type {import('../Metric.js').MetricCategory} */ category = 'assets';
  formula = 'latest annual DPS ÷ price';
  description = 'Cash dividend per krona invested, from the latest annual dividend.';
  naWhen = 'no dividend → shown as "—"';
  pitfalls = 'Extra dividends and cuts make one year unrepresentative.';
  /** @type {[string, string]} */ inputNames = ['dps', 'price'];
  /** @type {[string, string]} */ inputLabels = ['dividend per share', 'price'];
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  numerator(s) {
    return r12(s, 'dps');
  }
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  denominator(s) {
    return priceFact(s);
  }
  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  compute(s) {
    const dps = this.numerator(s);
    if (!isFiniteNumber(dps.value) || dps.value === 0) {
      /** @type {import('../Metric.js').MetricResult} */
      const none = { value: null, inputs: { dps, price: this.denominator(s) }, warnings: [], status: 'none' };
      return none;
    }
    return super.compute(s);
  }
}
