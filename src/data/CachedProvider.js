// @ts-check
import { DataProvider } from './DataProvider.js';
import { normalizeTicker } from './ticker.js';

/** @typedef {import('./types.js').Quote} Quote */

const SECOND = 1000;
const HOUR = 3600 * SECOND;

/** Time-to-live per resource (ms). Börsdata updates nightly, so most data is safe for a day. */
export const DEFAULT_TTL = Object.freeze({
  quote: 60 * SECOND,
  profile: 24 * HOUR,
  statements: 24 * HOUR,
  estimates: 24 * HOUR,
  peers: 24 * HOUR,
  priceHistory: 12 * HOUR,
});

const KEY_PREFIX = 'tf:v1:';

/**
 * @typedef {Object} StorageLike
 * @property {(key: string) => string|null} getItem
 * @property {(key: string, value: string) => void} setItem
 * @property {(key: string) => void} removeItem
 */

/**
 * Decorator that caches any DataProvider in memory and in localStorage.
 * Every storage call is wrapped in try/catch: a full or disabled storage
 * silently falls back to memory only. Failed calls are never cached.
 */
export class CachedProvider extends DataProvider {
  /**
   * @param {DataProvider} inner
   * @param {{ storage?: StorageLike|null, now?: () => number, ttl?: Partial<typeof DEFAULT_TTL> }} [options]
   */
  constructor(inner, options = {}) {
    super();
    this.inner = inner;
    this.storage = options.storage === undefined ? defaultStorage() : options.storage;
    this.now = options.now ?? Date.now;
    this.ttl = { ...DEFAULT_TTL, ...options.ttl };
    /** @type {Map<string, { expires: number, value: unknown }>} */
    this.memory = new Map();
    /** @type {Map<string, Promise<unknown>>} */
    this.inflight = new Map();
  }

  /**
   * @template T
   * @param {keyof typeof DEFAULT_TTL} resource
   * @param {string} key
   * @param {() => Promise<T>} load
   * @returns {Promise<T>}
   */
  async #cached(resource, key, load) {
    const fullKey = KEY_PREFIX + key;
    const hit = this.#read(fullKey);
    if (hit !== undefined) return /** @type {T} */ (hit);

    const pending = this.inflight.get(fullKey);
    if (pending) return /** @type {Promise<T>} */ (pending);

    const promise = load()
      .then((value) => {
        this.#write(fullKey, value, this.ttl[resource]);
        return value;
      })
      .finally(() => this.inflight.delete(fullKey));
    this.inflight.set(fullKey, promise);
    return promise;
  }

  /** @param {string} key @returns {unknown} undefined on miss */
  #read(key) {
    const now = this.now();
    const mem = this.memory.get(key);
    if (mem) {
      if (mem.expires > now) return mem.value;
      this.memory.delete(key);
    }
    if (!this.storage) return undefined;
    try {
      const raw = this.storage.getItem(key);
      if (!raw) return undefined;
      const entry = JSON.parse(raw);
      if (entry.expires > now) {
        this.memory.set(key, entry);
        return entry.value;
      }
      this.storage.removeItem(key);
    } catch (err) {
      console.warn('[CachedProvider] storage read failed; using memory only', err);
    }
    return undefined;
  }

  /** @param {string} key @param {unknown} value @param {number} ttl */
  #write(key, value, ttl) {
    const entry = { expires: this.now() + ttl, value };
    this.memory.set(key, entry);
    if (!this.storage) return;
    try {
      this.storage.setItem(key, JSON.stringify(entry));
    } catch (err) {
      console.warn('[CachedProvider] storage write failed; using memory only', err);
    }
  }

  /** @param {string} ticker */
  getQuote(ticker) {
    const t = normalizeTicker(ticker);
    return this.#cached('quote', `quote:${t}`, () => this.inner.getQuote(t));
  }

  /**
   * Serves cached quotes and fetches only the missing ones in one batched call.
   * @param {string[]} tickers
   * @returns {Promise<Quote[]>}
   */
  async getQuotes(tickers) {
    const wanted = [...new Set(tickers.map(normalizeTicker))];
    /** @type {Map<string, Quote>} */
    const found = new Map();
    const missing = [];
    for (const t of wanted) {
      const hit = /** @type {Quote|undefined} */ (this.#read(`${KEY_PREFIX}quote:${t}`));
      if (hit) found.set(t, hit);
      else missing.push(t);
    }
    if (missing.length) {
      for (const q of await this.inner.getQuotes(missing)) {
        const t = normalizeTicker(q.ticker);
        this.#write(`${KEY_PREFIX}quote:${t}`, q, this.ttl.quote);
        found.set(t, q);
      }
    }
    return wanted.flatMap((t) => (found.has(t) ? [/** @type {Quote} */ (found.get(t))] : []));
  }

  /** @param {string} ticker */
  getProfile(ticker) {
    const t = normalizeTicker(ticker);
    return this.#cached('profile', `profile:${t}`, () => this.inner.getProfile(t));
  }

  /** @param {string} ticker @param {import('./types.js').StatementOptions} [options] */
  getIncomeStatements(ticker, options = {}) {
    const t = normalizeTicker(ticker);
    return this.#cached('statements', `income:${t}:${stable(options)}`, () =>
      this.inner.getIncomeStatements(t, options),
    );
  }

  /** @param {string} ticker @param {import('./types.js').StatementOptions} [options] */
  getBalanceSheets(ticker, options = {}) {
    const t = normalizeTicker(ticker);
    return this.#cached('statements', `balance:${t}:${stable(options)}`, () =>
      this.inner.getBalanceSheets(t, options),
    );
  }

  /** @param {string} ticker @param {import('./types.js').StatementOptions} [options] */
  getCashFlows(ticker, options = {}) {
    const t = normalizeTicker(ticker);
    return this.#cached('statements', `cashflow:${t}:${stable(options)}`, () =>
      this.inner.getCashFlows(t, options),
    );
  }

  /** @param {string} ticker */
  getEstimates(ticker) {
    const t = normalizeTicker(ticker);
    return this.#cached('estimates', `estimates:${t}`, () => this.inner.getEstimates(t));
  }

  /** @param {string} ticker */
  getPeers(ticker) {
    const t = normalizeTicker(ticker);
    return this.#cached('peers', `peers:${t}`, () => this.inner.getPeers(t));
  }

  /** @param {string} ticker @param {{ years?: number }} [options] */
  getPriceHistory(ticker, options = {}) {
    const t = normalizeTicker(ticker);
    return this.#cached('priceHistory', `prices:${t}:${stable(options)}`, () =>
      this.inner.getPriceHistory(t, options),
    );
  }
}

/** @param {Record<string, unknown>} obj */
function stable(obj) {
  return JSON.stringify(Object.fromEntries(Object.entries(obj).sort(([a], [b]) => a.localeCompare(b))));
}

/** @returns {StorageLike|null} */
function defaultStorage() {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
