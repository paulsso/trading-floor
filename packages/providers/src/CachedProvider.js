// @ts-check
import { DataProvider } from './DataProvider.js';

const METHODS = /** @type {const} */ ([
  'searchInstruments',
  'getInstrument',
  'getSnapshot',
  'getHistory',
  'getPriceHistory',
  'getPeers',
  'getCalendar',
  'getHoldings',
  'getFactProvenance',
  'listInstruments',
]);

/**
 * In-memory LRU decorator over any DataProvider (spec §4.1). Fundamentals and
 * prices change at most daily, so entries live until `ttlMs` (set it to the
 * time until the next scheduled recompute). Concurrent identical calls share
 * one promise; failures are never cached.
 */
export class CachedProvider extends DataProvider {
  /**
   * @param {DataProvider} inner
   * @param {{ ttlMs: number, maxEntries?: number, clock?: () => number }} options
   */
  constructor(inner, { ttlMs, maxEntries = 500, clock = () => Date.now() }) {
    super();
    this.inner = inner;
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
    this.clock = clock;
    /** @type {Map<string, { expires: number, promise: Promise<unknown> }>} */
    this.entries = new Map();
    for (const method of METHODS) {
      /** @type {any} */ (this)[method] = (/** @type {unknown[]} */ ...args) => this.#cached(method, args);
    }
  }

  /** Drops everything, e.g. after a recompute. */
  clear() {
    this.entries.clear();
  }

  get size() {
    return this.entries.size;
  }

  /** @param {string} method @param {unknown[]} args */
  #cached(method, args) {
    const key = `${method}:${JSON.stringify(args)}`;
    const now = this.clock();
    const hit = this.entries.get(key);
    if (hit && hit.expires > now) {
      // refresh LRU position
      this.entries.delete(key);
      this.entries.set(key, hit);
      return hit.promise;
    }
    const promise = /** @type {any} */ (this.inner)[method](...args);
    const entry = { expires: now + this.ttlMs, promise };
    this.entries.set(key, entry);
    promise.catch(() => {
      if (this.entries.get(key) === entry) this.entries.delete(key);
    });
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      this.entries.delete(/** @type {string} */ (oldest));
    }
    return promise;
  }
}
