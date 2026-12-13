// @ts-check
import { normalizeTicker } from '../data/ticker.js';

/** @typedef {import('../data/types.js').Quote} Quote */

/**
 * @typedef {Object} WatchlistRow
 * @property {string} ticker
 * @property {Quote|null} quote   null when the provider doesn't know the ticker
 */

/**
 * Fetches quotes for every watchlist ticker in one batched call and returns
 * rows in watchlist order. Unknown tickers stay in the list with `quote: null`
 * so the user can see and remove them.
 *
 * @param {import('../data/DataProvider.js').DataProvider} provider
 * @param {import('./Watchlist.js').Watchlist} watchlist
 * @returns {Promise<WatchlistRow[]>}
 */
export async function loadWatchlistRows(provider, watchlist) {
  if (!watchlist.size) return [];
  const quotes = await provider.getQuotes([...watchlist.tickers]);
  const byTicker = new Map(quotes.map((q) => [normalizeTicker(q.ticker), q]));
  return watchlist.tickers.map((ticker) => ({ ticker, quote: byTicker.get(ticker) ?? null }));
}
