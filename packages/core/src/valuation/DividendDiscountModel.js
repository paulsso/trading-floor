// @ts-check
import { valueOf } from '../facts/factValue.js';
import { ValuationModel, marginOfSafety } from './ValuationModel.js';

/**
 * @typedef {Object} DdmDefaults
 * @property {{ default: number, min: number, max: number, step: number }} discountRate
 * @property {{ default: number, min: number, max: number, step: number }} growth
 */

/** Gordon growth (spec §4.5): D₁ ÷ (r − g), with D₁ = DPS·(1+g). */
export class DividendDiscountModel extends ValuationModel {
  id = 'ddm';
  label = 'Gordon growth (dividend discount)';
  description = 'Values the share as a dividend that grows forever at g, discounted at r.';

  /** @param {DdmDefaults} defaults */
  constructor(defaults) {
    super();
    this.defaults = defaults;
  }

  /** @returns {import('./ValuationModel.js').ParamSpec[]} */
  params() {
    const { discountRate: r, growth: g } = this.defaults;
    return [
      {
        id: 'r',
        label: 'Discount rate',
        min: r.min,
        max: r.max,
        step: r.step,
        default: r.default,
        unit: 'percent',
      },
      {
        id: 'g',
        label: 'Dividend growth',
        min: g.min,
        max: g.max,
        step: g.step,
        default: g.default,
        unit: 'percent',
      },
    ];
  }

  /**
   * @param {import('../analysis/types.js').FinancialSnapshot} snapshot
   * @param {Record<string, number>} [params]
   */
  value(snapshot, params = {}) {
    const { values, warnings } = this.resolveParams(this.params(), params);
    const dps = valueOf(snapshot.r12?.dps);
    const empty = { intrinsicValuePerShare: null, marginOfSafety: null, paramsUsed: values };
    if (dps === null || dps <= 0) return { ...empty, warnings: [...warnings, 'no dividend'] };
    if (values.r <= values.g)
      return { ...empty, warnings: [...warnings, 'discount rate must exceed dividend growth'] };
    const d1 = dps * (1 + values.g);
    const intrinsic = d1 / (values.r - values.g);
    return {
      intrinsicValuePerShare: intrinsic,
      marginOfSafety: marginOfSafety(intrinsic, snapshot.price),
      paramsUsed: values,
      breakdown: { dps, d1 },
      warnings,
    };
  }
}
