// @ts-check
import { assertConcrete } from '../abstract.js';
import { NotImplementedError } from '../errors/NotImplementedError.js';

/** @typedef {import('../analysis/types.js').SectorRef} SectorRef */
/** @typedef {import('../metrics/MetricRegistry.js').MetricRegistry} MetricRegistry */
/** @typedef {{ key: string, text: string }} Caveat */

/**
 * Tailors which metrics count for a kind of company (spec §4.6).
 * @abstract
 */
export class SectorProfile {
  /** @type {string} */ id = '';

  constructor() {
    assertConcrete(new.target, SectorProfile);
  }

  /** @abstract @param {SectorRef} _sectorRef @returns {boolean} */
  matches(_sectorRef) {
    throw new NotImplementedError(`${this.constructor.name}.matches`);
  }

  /**
   * Shown first; the only metrics counted in the signal summary.
   * @abstract
   * @param {MetricRegistry} _registry
   * @returns {string[]}
   */
  primaryMetrics(_registry) {
    throw new NotImplementedError(`${this.constructor.name}.primaryMetrics`);
  }

  /** Never shown for this profile. @returns {string[]} */
  hiddenMetrics() {
    return [];
  }

  /** Shown but labelled "less meaningful". @returns {string[]} */
  lessMeaningfulMetrics() {
    return [];
  }

  /** One-line banner (i18n key + English text), or null. @returns {Caveat|null} */
  caveat() {
    return null;
  }
}
