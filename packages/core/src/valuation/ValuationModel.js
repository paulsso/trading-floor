// @ts-check
import { assertConcrete } from '../abstract.js';
import { NotImplementedError } from '../errors/NotImplementedError.js';
import { clamp, isFiniteNumber, safeDivide } from '../math/safe.js';

/** @typedef {import('../analysis/types.js').FinancialSnapshot} FinancialSnapshot */
/** @typedef {import('../analysis/types.js').AnnualPoint} AnnualPoint */

/**
 * Drives UI sliders and MCP input validation.
 * @typedef {{ id: string, label: string, min: number, max: number, step: number, default: number, unit: 'percent'|'years' }} ParamSpec
 */

/**
 * @typedef {Object} ValuationResult
 * @property {number|null} intrinsicValuePerShare
 * @property {number|null} marginOfSafety   (intrinsic − price) ÷ intrinsic
 * @property {Record<string, number>} paramsUsed
 * @property {object} [breakdown]
 * @property {Array<Array<number|null>>} [sensitivity]
 * @property {string[]} warnings
 */

/** @typedef {{ history?: AnnualPoint[] }} ValuationContext */

/**
 * Intrinsic-value model (spec §4.5).
 * @abstract
 */
export class ValuationModel {
  /** @type {string} */ id = '';
  /** @type {string} */ label = '';
  /** @type {string} */ description = '';

  constructor() {
    assertConcrete(new.target, ValuationModel);
  }

  /**
   * @abstract
   * @param {FinancialSnapshot} [_snapshot]
   * @param {ValuationContext} [_ctx]
   * @returns {ParamSpec[]}
   */
  params(_snapshot, _ctx) {
    throw new NotImplementedError(`${this.constructor.name}.params`);
  }

  /**
   * @abstract
   * @param {FinancialSnapshot} _snapshot
   * @param {Record<string, number>} [_params]
   * @param {ValuationContext} [_ctx]
   * @returns {ValuationResult}
   */
  value(_snapshot, _params, _ctx) {
    throw new NotImplementedError(`${this.constructor.name}.value`);
  }

  /**
   * Validates params against the specs: unknown keys are rejected, values are
   * clamped into range (with a warning) and missing ones take the default.
   * @param {ParamSpec[]} specs
   * @param {Record<string, number>} [params]
   * @returns {{ values: Record<string, number>, warnings: string[] }}
   */
  resolveParams(specs, params = {}) {
    const known = new Set(specs.map((s) => s.id));
    const unknown = Object.keys(params).filter((k) => !known.has(k));
    if (unknown.length) {
      throw new RangeError(
        `Unknown parameter(s) for ${this.id}: ${unknown.join(', ')}. Allowed: ${[...known].join(', ')}`,
      );
    }
    /** @type {Record<string, number>} */
    const values = {};
    /** @type {string[]} */
    const warnings = [];
    for (const spec of specs) {
      const raw = params[spec.id];
      if (raw === undefined || raw === null) {
        values[spec.id] = spec.default;
      } else if (!isFiniteNumber(raw)) {
        throw new RangeError(`Parameter ${spec.id} must be a number`);
      } else {
        values[spec.id] = clamp(raw, spec.min, spec.max);
        if (values[spec.id] !== raw) warnings.push(`${spec.label} clamped to ${values[spec.id]}`);
      }
    }
    return { values, warnings };
  }
}

/**
 * @param {number|null} intrinsic
 * @param {number|null} price
 * @returns {number|null}
 */
export function marginOfSafety(intrinsic, price) {
  if (!isFiniteNumber(intrinsic) || !isFiniteNumber(price) || intrinsic <= 0) return null;
  return safeDivide(intrinsic - price, intrinsic);
}
