// @ts-check
import { valueOf } from '../facts/factValue.js';
import { ValuationModel, marginOfSafety } from './ValuationModel.js';

/** Graham's ceiling: P/E 15 × P/B 1.5 = 22.5. Part of the formula's definition, not a tunable. */
const GRAHAM_MULTIPLIER = 22.5;

/** Graham number (spec §4.5): √(22.5 × EPS × BVPS). */
export class GrahamNumber extends ValuationModel {
  id = 'graham';
  label = 'Graham number';
  description =
    'Benjamin Graham’s upper bound for a defensive investor: √(22.5 × EPS × book value per share).';

  /** @returns {import('./ValuationModel.js').ParamSpec[]} */
  params() {
    return [];
  }

  /**
   * @param {import('../analysis/types.js').FinancialSnapshot} snapshot
   * @param {Record<string, number>} [params]
   */
  value(snapshot, params = {}) {
    const { values, warnings } = this.resolveParams([], params);
    const eps = valueOf(snapshot.r12?.eps_basic);
    const bvps = valueOf(snapshot.derived?.book_value_per_share);
    const empty = { intrinsicValuePerShare: null, marginOfSafety: null, paramsUsed: values };
    if (eps === null || eps <= 0) return { ...empty, warnings: [...warnings, 'EPS must be positive'] };
    if (bvps === null || bvps <= 0)
      return { ...empty, warnings: [...warnings, 'book value per share must be positive'] };
    const intrinsic = Math.sqrt(GRAHAM_MULTIPLIER * eps * bvps);
    return {
      intrinsicValuePerShare: intrinsic,
      marginOfSafety: marginOfSafety(intrinsic, snapshot.price),
      paramsUsed: values,
      breakdown: { eps, bvps },
      warnings,
    };
  }
}
