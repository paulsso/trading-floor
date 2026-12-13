// @ts-check
import { derivedFact } from '../../facts/factValue.js';
import { isFiniteNumber } from '../../math/safe.js';
import { Metric, na, ok } from '../Metric.js';
import { latest, priceFact } from '../inputs.js';

export class NavDiscount extends Metric {
  id = 'nav_discount';
  label = 'Discount to NAV (substansrabatt)';
  /** @type {import('../Metric.js').MetricCategory} */ category = 'sector';
  /** @type {import('../Metric.js').MetricDirection} */ direction = 'higherIsCheaper';
  /** @type {import('../Metric.js').MetricFormat} */ format = 'percent';
  formula = '1 − price ÷ NAV per share';
  description = 'How far below its net asset value the share trades; negative means a premium.';
  naWhen = 'no NAV fact';
  pitfalls = 'Some discount is normal for holding companies (costs, taxes, control).';

  /** @param {import('../../analysis/types.js').FinancialSnapshot} s */
  compute(s) {
    const price = priceFact(s);
    const nav = latest(s, 'nav_per_share');
    const inputs = { price, nav_per_share: nav };
    if (!isFiniteNumber(nav.value) || nav.value <= 0) return na('no NAV per share', inputs);
    if (!isFiniteNumber(price.value)) return na('missing price', inputs);
    const value = 1 - price.value / nav.value;
    return ok(derivedFact(value, [price, nav]).value, inputs, value < 0 ? ['premium to NAV'] : []);
  }
}
