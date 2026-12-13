// @ts-check
import { normalizeTicker } from '../data/ticker.js';

export const MAX_WATCHLIST_SIZE = 20;

/**
 * Immutable ordered list of tickers the user tracks. Every mutator returns a
 * new Watchlist, which keeps Store updates simple.
 */
export class Watchlist {
  /** @type {readonly string[]} */
  #tickers;

  /**
   * @param {Iterable<string>} [tickers]
   * @param {{ max?: number }} [options]
   */
  constructor(tickers = [], options = {}) {
    this.max = options.max ?? MAX_WATCHLIST_SIZE;
    const unique = [...new Set([...tickers].map(normalizeTicker).filter(Boolean))];
    this.#tickers = Object.freeze(unique.slice(0, this.max));
  }

  /** @returns {readonly string[]} */
  get tickers() {
    return this.#tickers;
  }

  get size() {
    return this.#tickers.length;
  }

  get isFull() {
    return this.size >= this.max;
  }

  /** @param {string} ticker */
  has(ticker) {
    return this.#tickers.includes(normalizeTicker(ticker));
  }

  /**
   * Adds a ticker at the end. Adding one that is already present is a no-op.
   * @param {string} ticker
   * @returns {Watchlist}
   */
  add(ticker) {
    const t = normalizeTicker(ticker);
    if (!t) throw new TypeError('Ticker is empty.');
    if (this.has(t)) return this;
    if (this.isFull) throw new RangeError(`Watchlist is full (max ${this.max} tickers).`);
    return this.#with([...this.#tickers, t]);
  }

  /** @param {string} ticker @returns {Watchlist} */
  remove(ticker) {
    const t = normalizeTicker(ticker);
    return this.has(t) ? this.#with(this.#tickers.filter((x) => x !== t)) : this;
  }

  /**
   * Moves a ticker to a new position (clamped to the list bounds).
   * @param {string} ticker @param {number} toIndex @returns {Watchlist}
   */
  move(ticker, toIndex) {
    const t = normalizeTicker(ticker);
    if (!this.has(t)) return this;
    const rest = this.#tickers.filter((x) => x !== t);
    const i = Math.max(0, Math.min(rest.length, Math.trunc(toIndex)));
    return this.#with([...rest.slice(0, i), t, ...rest.slice(i)]);
  }

  /** @param {string[]} tickers */
  #with(tickers) {
    return new Watchlist(tickers, { max: this.max });
  }

  toJSON() {
    return [...this.#tickers];
  }
}
