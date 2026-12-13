// @ts-check
import { DataProvider } from './DataProvider.js';
import { NetworkError, ProviderError, RateLimitError, UnknownTickerError } from './errors.js';
import { normalizeTicker } from './ticker.js';

const DEFAULT_TIMEOUT_MS = 15_000;

/**
 * Calls the local /server proxy, which holds the API key and maps the
 * upstream API to the provider-neutral shapes in types.js.
 */
export class HttpProvider extends DataProvider {
  /**
   * @param {{ baseUrl?: string, fetch?: typeof fetch, timeoutMs?: number }} [options]
   */
  constructor(options = {}) {
    super();
    this.baseUrl = (options.baseUrl ?? '/api').replace(/\/$/, '');
    this.fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  /**
   * @param {string} path
   * @param {Record<string, string|number|undefined>} [query]
   * @param {string} [ticker] used for the unknown-ticker message
   */
  async #get(path, query = {}, ticker = '') {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) if (v !== undefined) params.set(k, String(v));
    const qs = params.toString();
    const url = `${this.baseUrl}${path}${qs ? `?${qs}` : ''}`;

    let res;
    try {
      res = await this.fetch(url, { signal: AbortSignal.timeout(this.timeoutMs) });
    } catch (err) {
      throw new NetworkError('Could not reach the data service. Is `npm run dev:server` running?', {
        cause: err,
      });
    }

    /** @type {any} */
    let body = null;
    try {
      body = await res.json();
    } catch {
      /* non-JSON error page; handled below */
    }

    if (res.ok) return body;
    if (res.status === 404 && body?.code === 'unknown_ticker') throw new UnknownTickerError(ticker);
    if (res.status === 429) {
      const retry = Number(res.headers.get('Retry-After') ?? body?.retryAfter);
      throw new RateLimitError(Number.isFinite(retry) ? retry : null);
    }
    throw new ProviderError(body?.error ?? `Data service error (HTTP ${res.status}).`, {
      status: res.status,
    });
  }

  /** @param {string} resource @param {string} ticker @param {Record<string, string|number|undefined>} [query] */
  #resource(resource, ticker, query) {
    const t = normalizeTicker(ticker);
    return this.#get(`/${resource}/${encodeURIComponent(t)}`, query, t);
  }

  /** @param {string} ticker */
  getQuote(ticker) {
    return this.#resource('quote', ticker);
  }

  /** @param {string[]} tickers */
  async getQuotes(tickers) {
    if (!tickers.length) return [];
    const body = await this.#get('/quotes', { tickers: tickers.map(normalizeTicker).join(',') });
    return body.quotes;
  }

  /** @param {string} ticker */
  getProfile(ticker) {
    return this.#resource('profile', ticker);
  }

  /** @param {string} ticker @param {import('./types.js').StatementOptions} [options] */
  getIncomeStatements(ticker, options = {}) {
    return this.#resource('income', ticker, options);
  }

  /** @param {string} ticker @param {import('./types.js').StatementOptions} [options] */
  getBalanceSheets(ticker, options = {}) {
    return this.#resource('balance', ticker, options);
  }

  /** @param {string} ticker @param {import('./types.js').StatementOptions} [options] */
  getCashFlows(ticker, options = {}) {
    return this.#resource('cashflow', ticker, options);
  }

  /** @param {string} ticker */
  getEstimates(ticker) {
    return this.#resource('estimates', ticker);
  }

  /** @param {string} ticker */
  getPeers(ticker) {
    return this.#resource('peers', ticker);
  }

  /** @param {string} ticker @param {{ years?: number }} [options] */
  getPriceHistory(ticker, options = {}) {
    return this.#resource('prices', ticker, options);
  }
}
