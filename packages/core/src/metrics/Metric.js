// @ts-check
import { assertConcrete } from '../abstract.js';
import { NotImplementedError } from '../errors/NotImplementedError.js';

/** @typedef {import('../analysis/types.js').FinancialSnapshot} FinancialSnapshot */
/** @typedef {import('../facts/factValue.js').FactValue} FactValue */
/** @typedef {'earnings'|'enterprise'|'assets'|'quality'|'sector'} MetricCategory */
/** @typedef {'lowerIsCheaper'|'higherIsCheaper'|'higherIsBetter'|'lowerIsBetter'} MetricDirection */
/** @typedef {'multiple'|'percent'|'ratio'|'currency'} MetricFormat */

/**
 * `status`: 'ok' (value present), 'na' (not meaningful; `warnings[0]` is the
 * reason), 'none' (legitimately nothing, e.g. no dividend → shown as "—").
 * @typedef {{ value: number|null, inputs: Record<string, FactValue>, warnings: string[], status: 'ok'|'na'|'none' }} MetricResult
 */

/** Directions that produce cheap/fair/expensive signals. */
export const VALUATION_DIRECTIONS = Object.freeze(['lowerIsCheaper', 'higherIsCheaper']);

/**
 * A valuation or quality metric (spec §4.3). Subclasses set the descriptive
 * fields and implement compute().
 * @abstract
 */
export class Metric {
  /** @type {string} */ id = '';
  /** @type {string} */ label = '';
  /** @type {MetricCategory} */ category = 'earnings';
  /** @type {string} */ formula = '';
  /** @type {string} */ description = '';
  /** @type {MetricDirection} */ direction = 'lowerIsCheaper';
  /** @type {MetricFormat} */ format = 'multiple';
  /** @type {string} human-readable N/A conditions (for explain_metric) */ naWhen = '';
  /** @type {string} common misreadings */ pitfalls = '';
  /** Disabled metrics exist in code but are hidden everywhere (spec §4.4). */
  enabled = true;

  constructor() {
    assertConcrete(new.target, Metric);
  }

  /** True when the metric yields cheap/fair/expensive signals. */
  get isValuation() {
    return VALUATION_DIRECTIONS.includes(this.direction);
  }

  /**
   * @abstract
   * @param {FinancialSnapshot} _snapshot
   * @returns {MetricResult}
   */
  compute(_snapshot) {
    throw new NotImplementedError(`${this.constructor.name}.compute`);
  }

  /** Static metadata for describeMetric / explain_metric. */
  describe() {
    const { id, label, category, formula, description, direction, format, naWhen, pitfalls, enabled } = this;
    return { id, label, category, formula, description, direction, format, naWhen, pitfalls, enabled };
  }
}

/**
 * @param {number|null} value
 * @param {Record<string, FactValue>} inputs
 * @param {string[]} [warnings]
 * @returns {MetricResult}
 */
export function ok(value, inputs, warnings = []) {
  return { value, inputs, warnings, status: 'ok' };
}

/**
 * @param {string} reason
 * @param {Record<string, FactValue>} inputs
 * @returns {MetricResult}
 */
export function na(reason, inputs) {
  return { value: null, inputs, warnings: [reason], status: 'na' };
}
