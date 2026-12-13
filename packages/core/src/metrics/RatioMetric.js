// @ts-check
import { assertConcrete } from '../abstract.js';
import { NotImplementedError } from '../errors/NotImplementedError.js';
import { isFiniteNumber } from '../math/safe.js';
import { Metric, ok, na } from './Metric.js';

/** @typedef {import('../analysis/types.js').FinancialSnapshot} FinancialSnapshot */
/** @typedef {import('../facts/factValue.js').FactValue} FactValue */

/**
 * numerator ÷ denominator (spec §4.3). Returns null with a reason that names
 * the input when the denominator is ≤ 0, missing or non-finite, when the
 * numerator is missing, or when a multiple would come out negative.
 * @abstract
 */
export class RatioMetric extends Metric {
  /** @type {[string, string]} input names, e.g. ['price', 'eps_basic'] */
  inputNames = ['numerator', 'denominator'];
  /** @type {[string, string]} readable names used in reasons, e.g. ['price', 'earnings'] */
  inputLabels = ['numerator', 'denominator'];

  constructor() {
    super();
    assertConcrete(new.target, RatioMetric);
  }

  /** @abstract @param {FinancialSnapshot} _s @returns {FactValue} */
  numerator(_s) {
    throw new NotImplementedError(`${this.constructor.name}.numerator`);
  }

  /** @abstract @param {FinancialSnapshot} _s @returns {FactValue} */
  denominator(_s) {
    throw new NotImplementedError(`${this.constructor.name}.denominator`);
  }

  /** @param {FinancialSnapshot} snapshot */
  compute(snapshot) {
    const n = this.numerator(snapshot);
    const d = this.denominator(snapshot);
    const [nName, dName] = this.inputNames;
    const [nLabel, dLabel] = this.inputLabels;
    const inputs = { [nName]: n, [dName]: d };

    if (!isFiniteNumber(d.value)) return na(`missing ${dLabel}`, inputs);
    if (d.value === 0) return na(`${dLabel} is zero`, inputs);
    if (d.value < 0) return na(`negative ${dLabel}`, inputs);
    if (!isFiniteNumber(n.value)) return na(`missing ${nLabel}`, inputs);

    const value = n.value / d.value;
    if (this.format === 'multiple' && value < 0) return na(`negative ${nLabel}`, inputs);
    return ok(value, inputs, n.value < 0 ? [`negative ${nLabel}`] : []);
  }
}
