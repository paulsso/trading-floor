// @ts-check
import { assertConcrete, NotImplementedError } from '@tf/core';

/** @typedef {import('@tf/core/src/analysis/types.js').FinancialSnapshot} FinancialSnapshot */
/** @typedef {import('@tf/core/src/analysis/types.js').AnnualPoint} AnnualPoint */
/** @typedef {import('@tf/core/src/analysis/types.js').InstrumentSummary} InstrumentSummary */
/** @typedef {{ date: string, close: number }} PricePoint */

/**
 * Source of curated data for the domain layer (spec §4.1). Implementations:
 * MockProvider (fixtures), DatastoreProvider (Milestone 6), CachedProvider.
 * @abstract
 */
export class DataProvider {
  constructor() {
    assertConcrete(new.target, DataProvider);
  }

  /** @param {string} _query @param {{ market?: string, limit?: number }} [_opts] @returns {Promise<InstrumentSummary[]>} */
  async searchInstruments(_query, _opts) {
    throw new NotImplementedError(`${this.constructor.name}.searchInstruments`);
  }

  /** Instrument + entity + share classes + calendar. @param {string} _instrumentId @returns {Promise<any>} */
  async getInstrument(_instrumentId) {
    throw new NotImplementedError(`${this.constructor.name}.getInstrument`);
  }

  /** @param {string} _instrumentId @param {{ asOf?: string }} [_opts] @returns {Promise<FinancialSnapshot>} */
  async getSnapshot(_instrumentId, _opts) {
    throw new NotImplementedError(`${this.constructor.name}.getSnapshot`);
  }

  /** @param {string} _instrumentId @param {{ years?: number }} [_opts] @returns {Promise<AnnualPoint[]>} */
  async getHistory(_instrumentId, _opts) {
    throw new NotImplementedError(`${this.constructor.name}.getHistory`);
  }

  /** @param {string} _instrumentId @param {{ from?: string, to?: string }} [_opts] @returns {Promise<PricePoint[]>} */
  async getPriceHistory(_instrumentId, _opts) {
    throw new NotImplementedError(`${this.constructor.name}.getPriceHistory`);
  }

  /** @param {string} _instrumentId @param {{ limit?: number }} [_opts] @returns {Promise<string[]>} */
  async getPeers(_instrumentId, _opts) {
    throw new NotImplementedError(`${this.constructor.name}.getPeers`);
  }

  /** @param {string} _instrumentId @returns {Promise<{ nextReport: string|null, nextExDividend: string|null }>} */
  async getCalendar(_instrumentId) {
    throw new NotImplementedError(`${this.constructor.name}.getCalendar`);
  }

  /** @param {string} _entityId @returns {Promise<{ insider: any[], shorts: any[], shareCounts: any[] }>} */
  async getHoldings(_entityId) {
    throw new NotImplementedError(`${this.constructor.name}.getHoldings`);
  }

  /** Fact versions + sources + derivation. @param {string} _entityId @param {string} _conceptId @param {string} _period @returns {Promise<any[]>} */
  async getFactProvenance(_entityId, _conceptId, _period) {
    throw new NotImplementedError(`${this.constructor.name}.getFactProvenance`);
  }

  /**
   * Instrument ids in a universe; used by screen(). Not in the spec's list: added
   * because screening needs to enumerate instruments.
   * @param {{ segment?: string, sector?: string, branch?: string }} [_filter]
   * @returns {Promise<string[]>}
   */
  async listInstruments(_filter) {
    throw new NotImplementedError(`${this.constructor.name}.listInstruments`);
  }
}
