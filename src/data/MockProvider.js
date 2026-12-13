// @ts-check
import { DataProvider } from './DataProvider.js';
import { UnknownTickerError } from './errors.js';
import { normalizeTicker } from './ticker.js';
import { INCOME_FIELDS, BALANCE_FIELDS, CASH_FLOW_FIELDS, pickFields } from './statementFields.js';

/** @typedef {import('./types.js').Statement} Statement */
/** @typedef {import('./types.js').StatementOptions} StatementOptions */

/**
 * @typedef {Object} Fixture
 * @property {import('./types.js').Quote} quote
 * @property {import('./types.js').CompanyProfile} profile
 * @property {{ annual: Statement[], ttm: Statement[], quarter: Statement[] }} statements
 * @property {import('./types.js').Estimates} estimates
 * @property {string[]} peers
 * @property {import('./types.js').PricePoint[]} priceHistory
 */

/** @type {Record<string, Fixture>} */
const BUNDLED = Object.fromEntries(
  Object.values(
    /** @type {Record<string, { default: Fixture }>} */ (
      import.meta.glob('./fixtures/*.json', { eager: true })
    ),
  ).map((m) => [normalizeTicker(m.default.quote.ticker), m.default]),
);

const DEFAULT_LIMIT = 10;
const DAY_MS = 86_400_000;
const DAYS_PER_YEAR = 365.25;

/**
 * Serves the synthetic fixtures in src/data/fixtures. Default in dev and tests,
 * so the app runs with no API key.
 */
export class MockProvider extends DataProvider {
  /**
   * @param {{ fixtures?: Record<string, Fixture>, latencyMs?: number }} [options]
   */
  constructor(options = {}) {
    super();
    this.fixtures = options.fixtures ?? BUNDLED;
    this.latencyMs = options.latencyMs ?? 0;
  }

  /** Tickers available in mock mode. */
  tickers() {
    return Object.keys(this.fixtures).sort();
  }

  /** @param {string} ticker @returns {Promise<Fixture>} */
  async #fixture(ticker) {
    if (this.latencyMs) await new Promise((r) => setTimeout(r, this.latencyMs));
    const f = this.fixtures[normalizeTicker(ticker)];
    if (!f) throw new UnknownTickerError(ticker);
    return structuredClone(f);
  }

  /**
   * @param {string} ticker @param {StatementOptions | undefined} options @param {string[]} fields
   */
  async #statements(ticker, options, fields) {
    const f = await this.#fixture(ticker);
    const list = f.statements[options?.period ?? 'annual'] ?? [];
    return [...list]
      .sort((a, b) => b.fiscalYear - a.fiscalYear || (b.fiscalQuarter ?? 0) - (a.fiscalQuarter ?? 0))
      .slice(0, options?.limit ?? DEFAULT_LIMIT)
      .map((s) => pickFields(/** @type {Record<string, unknown>} */ (/** @type {unknown} */ (s)), fields));
  }

  /** @param {string} ticker */
  async getQuote(ticker) {
    return (await this.#fixture(ticker)).quote;
  }

  /** @param {string} ticker */
  async getProfile(ticker) {
    return (await this.#fixture(ticker)).profile;
  }

  /** @param {string} ticker @param {StatementOptions} [options] */
  async getIncomeStatements(ticker, options) {
    return this.#statements(ticker, options, INCOME_FIELDS);
  }

  /** @param {string} ticker @param {StatementOptions} [options] */
  async getBalanceSheets(ticker, options) {
    return this.#statements(ticker, options, BALANCE_FIELDS);
  }

  /** @param {string} ticker @param {StatementOptions} [options] */
  async getCashFlows(ticker, options) {
    return this.#statements(ticker, options, CASH_FLOW_FIELDS);
  }

  /** @param {string} ticker */
  async getEstimates(ticker) {
    return (await this.#fixture(ticker)).estimates;
  }

  /** @param {string} ticker */
  async getPeers(ticker) {
    return (await this.#fixture(ticker)).peers;
  }

  /** @param {string} ticker @param {{ years?: number }} [options] */
  async getPriceHistory(ticker, options = {}) {
    const { priceHistory } = await this.#fixture(ticker);
    if (!priceHistory.length || !options.years) return priceHistory;
    const last = Date.parse(priceHistory[priceHistory.length - 1].date);
    const cutoff = last - options.years * DAYS_PER_YEAR * DAY_MS;
    return priceHistory.filter((p) => Date.parse(p.date) >= cutoff);
  }
}
