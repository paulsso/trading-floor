// @ts-check
import { normalize, MAX_HISTORY_YEARS } from './normalize.js';

/** @typedef {import('./DataProvider.js').DataProvider} DataProvider */
/** @typedef {import('./normalize.js').FinancialSnapshot} FinancialSnapshot */

/** Quarters of balance sheets fetched; only the latest is used. */
const BALANCE_QUARTERS = 1;

/**
 * Fetches everything needed for one ticker in parallel and normalizes it.
 * Quote and profile are required (their errors propagate, e.g. UnknownTickerError);
 * every other resource degrades to empty so partial data still renders.
 *
 * @param {DataProvider} provider
 * @param {string} ticker
 * @param {{ now?: Date, historyYears?: number }} [options]
 * @returns {Promise<FinancialSnapshot>}
 */
export async function loadSnapshot(provider, ticker, options = {}) {
  const now = options.now ?? new Date();
  const years = options.historyYears ?? MAX_HISTORY_YEARS;

  const [quote, profile] = await Promise.all([provider.getQuote(ticker), provider.getProfile(ticker)]);

  const optional = await Promise.allSettled([
    provider.getIncomeStatements(ticker, { period: 'ttm', limit: 1 }),
    provider.getCashFlows(ticker, { period: 'ttm', limit: 1 }),
    provider.getBalanceSheets(ticker, { period: 'quarter', limit: BALANCE_QUARTERS }),
    provider.getIncomeStatements(ticker, { period: 'annual', limit: years }),
    provider.getBalanceSheets(ticker, { period: 'annual', limit: years }),
    provider.getCashFlows(ticker, { period: 'annual', limit: years }),
    provider.getEstimates(ticker),
    provider.getPriceHistory(ticker, { years }),
  ]);

  /** @type {string[]} */
  const failures = [];
  /**
   * @template T
   * @param {PromiseSettledResult<T>} r
   * @param {T} fallback
   * @param {string} label
   * @returns {T}
   */
  const value = (r, fallback, label) => {
    if (r.status === 'fulfilled') return r.value;
    console.warn(`[loadSnapshot] ${ticker}: ${label} failed`, r.reason);
    failures.push(label);
    return fallback;
  };

  const snapshot = normalize({
    quote,
    profile,
    ttmIncome: value(optional[0], [], 'TTM income'),
    ttmCashFlow: value(optional[1], [], 'TTM cash flow'),
    quarterBalance: value(optional[2], [], 'balance sheet'),
    annualIncome: value(optional[3], [], 'annual income'),
    annualBalance: value(optional[4], [], 'annual balance'),
    annualCashFlow: value(optional[5], [], 'annual cash flow'),
    estimates: value(optional[6], null, 'estimates'),
    priceHistory: value(optional[7], [], 'price history'),
    now,
  });
  if (failures.length) snapshot.dataWarnings.push(`Could not load: ${failures.join(', ')}.`);
  return snapshot;
}
