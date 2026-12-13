// @ts-check
import { NotImplementedError } from './errors.js';

/** @typedef {import('./types.js').Quote} Quote */
/** @typedef {import('./types.js').CompanyProfile} CompanyProfile */
/** @typedef {import('./types.js').Statement} Statement */
/** @typedef {import('./types.js').StatementOptions} StatementOptions */
/** @typedef {import('./types.js').Estimates} Estimates */
/** @typedef {import('./types.js').PricePoint} PricePoint */

/**
 * Abstract source of market data. Concrete providers: MockProvider (fixtures),
 * HttpProvider (/server proxy) and CachedProvider (decorator).
 * @abstract
 */
export class DataProvider {
  constructor() {
    if (new.target === DataProvider) throw new TypeError('DataProvider is abstract');
  }

  /** @param {string} _ticker @returns {Promise<Quote>} */
  async getQuote(_ticker) {
    throw new NotImplementedError('getQuote');
  }

  /**
   * Batched quotes for the watchlist. Unknown tickers are omitted from the result.
   * The default implementation fans out to getQuote; providers may override it.
   * @param {string[]} tickers
   * @returns {Promise<Quote[]>}
   */
  async getQuotes(tickers) {
    const settled = await Promise.allSettled(tickers.map((t) => this.getQuote(t)));
    return settled.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  }

  /** @param {string} _ticker @returns {Promise<CompanyProfile>} */
  async getProfile(_ticker) {
    throw new NotImplementedError('getProfile');
  }

  /** @param {string} _ticker @param {StatementOptions} [_options] @returns {Promise<Statement[]>} */
  async getIncomeStatements(_ticker, _options) {
    throw new NotImplementedError('getIncomeStatements');
  }

  /** @param {string} _ticker @param {StatementOptions} [_options] @returns {Promise<Statement[]>} */
  async getBalanceSheets(_ticker, _options) {
    throw new NotImplementedError('getBalanceSheets');
  }

  /** @param {string} _ticker @param {StatementOptions} [_options] @returns {Promise<Statement[]>} */
  async getCashFlows(_ticker, _options) {
    throw new NotImplementedError('getCashFlows');
  }

  /** @param {string} _ticker @returns {Promise<Estimates>} */
  async getEstimates(_ticker) {
    throw new NotImplementedError('getEstimates');
  }

  /** @param {string} _ticker @returns {Promise<string[]>} */
  async getPeers(_ticker) {
    throw new NotImplementedError('getPeers');
  }

  /** @param {string} _ticker @param {{ years?: number }} [_options] @returns {Promise<PricePoint[]>} */
  async getPriceHistory(_ticker, _options) {
    throw new NotImplementedError('getPriceHistory');
  }
}
