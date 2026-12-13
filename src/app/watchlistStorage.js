// @ts-check
import { Watchlist } from './Watchlist.js';

export const WATCHLIST_KEY = 'tf:watchlist';

/** @typedef {import('../data/CachedProvider.js').StorageLike} StorageLike */

/** @returns {StorageLike|null} */
function defaultStorage() {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/**
 * Loads the saved watchlist. Corrupt or unavailable storage yields an empty list.
 * @param {StorageLike|null} [storage]
 * @returns {Watchlist}
 */
export function loadWatchlist(storage = defaultStorage()) {
  if (!storage) return new Watchlist();
  try {
    const raw = storage.getItem(WATCHLIST_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Watchlist(Array.isArray(parsed) ? parsed.filter((t) => typeof t === 'string') : []);
  } catch (err) {
    console.warn('[watchlist] could not read saved watchlist; starting empty', err);
    return new Watchlist();
  }
}

/**
 * Persists the watchlist. Returns false (and logs) when storage is unavailable.
 * @param {Watchlist} watchlist
 * @param {StorageLike|null} [storage]
 * @returns {boolean}
 */
export function saveWatchlist(watchlist, storage = defaultStorage()) {
  if (!storage) return false;
  try {
    storage.setItem(WATCHLIST_KEY, JSON.stringify(watchlist));
    return true;
  } catch (err) {
    console.warn('[watchlist] could not save watchlist; changes last until reload', err);
    return false;
  }
}
