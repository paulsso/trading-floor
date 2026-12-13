// @ts-check
import { NetworkError, ProviderError, RateLimitError } from '../../../src/data/errors.js';
import { RateLimiter } from './RateLimiter.js';

export const BORSDATA_BASE_URL = 'https://apiservice.borsdata.se';
const TIMEOUT_MS = 10_000;
const MAX_429_RETRIES = 3;
const DEFAULT_RETRY_AFTER_S = 2;
const SERVER_ERROR_BACKOFF_MS = 500;
/** Börsdata asks clients to stay below ~10K calls per day. */
export const DAILY_SOFT_LIMIT = 10_000;
const DAILY_WARN_AT = 8_000;

/**
 * Thin HTTP client for the Börsdata REST API. The key goes in the query
 * string as `authKey` (exact casing; a header is rejected with 403).
 * The key is never logged or included in error messages.
 */
export class BorsdataClient {
  /**
   * @param {{
   *   apiKey: string,
   *   baseUrl?: string,
   *   fetch?: typeof fetch,
   *   limiter?: RateLimiter,
   *   sleep?: (ms: number) => Promise<void>,
   *   now?: () => number,
   *   onResponse?: (path: string, query: Record<string, string>, body: unknown) => void,
   * }} options
   */
  constructor(options) {
    if (!options.apiKey) throw new TypeError('Börsdata API key is required');
    this.apiKey = options.apiKey;
    this.baseUrl = options.baseUrl ?? BORSDATA_BASE_URL;
    this.fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
    this.sleep = options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.now = options.now ?? Date.now;
    this.limiter = options.limiter ?? new RateLimiter({ now: this.now, sleep: this.sleep });
    this.onResponse = options.onResponse ?? null;
    this.day = '';
    this.callsToday = 0;
  }

  /**
   * @param {string} path  e.g. '/v1/instruments'
   * @param {Record<string, string|number|undefined>} [query]
   * @returns {Promise<any>}
   */
  async get(path, query = {}) {
    /** @type {Record<string, string>} */
    const clean = {};
    for (const [k, v] of Object.entries(query)) if (v !== undefined) clean[k] = String(v);
    const url = new URL(path, this.baseUrl);
    for (const [k, v] of Object.entries(clean)) url.searchParams.set(k, v);
    url.searchParams.set('authKey', this.apiKey);

    for (let attempt = 0; ; attempt++) {
      await this.limiter.acquire();
      this.#count();
      let res;
      try {
        res = await this.fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      } catch (err) {
        if (attempt === 0) {
          await this.sleep(SERVER_ERROR_BACKOFF_MS);
          continue;
        }
        throw new NetworkError(`Could not reach Börsdata (${path}).`, { cause: redact(err, this.apiKey) });
      }

      if (res.status === 429) {
        const retryAfter = Number(res.headers.get('Retry-After')) || DEFAULT_RETRY_AFTER_S;
        if (attempt < MAX_429_RETRIES) {
          console.warn(`[borsdata] 429 on ${path}; retrying in ${retryAfter}s`);
          await this.sleep(retryAfter * 1000 * (attempt + 1));
          continue;
        }
        throw new RateLimitError(retryAfter);
      }
      if (res.status >= 500 && attempt === 0) {
        await this.sleep(SERVER_ERROR_BACKOFF_MS);
        continue;
      }
      if (res.status === 401 || res.status === 403) {
        throw new ProviderError(
          'Börsdata rejected the request (HTTP ' +
            res.status +
            '). Check API_KEY and that your membership includes API access (Pro+).',
          { status: 502 },
        );
      }
      if (!res.ok) {
        throw new ProviderError(`Börsdata returned HTTP ${res.status} for ${path}.`, {
          status: res.status === 404 ? 404 : 502,
        });
      }
      const body = await res.json();
      this.onResponse?.(path, clean, body);
      return body;
    }
  }

  #count() {
    const day = new Date(this.now()).toISOString().slice(0, 10);
    if (day !== this.day) {
      this.day = day;
      this.callsToday = 0;
    }
    this.callsToday++;
    if (this.callsToday === DAILY_WARN_AT) {
      console.warn(
        `[borsdata] ${DAILY_WARN_AT} calls today; Börsdata asks to stay below ${DAILY_SOFT_LIMIT}/day.`,
      );
    }
  }

  stats() {
    return { callsToday: this.callsToday, day: this.day, dailySoftLimit: DAILY_SOFT_LIMIT };
  }
}

/**
 * Strips the API key from an error before it is attached as a cause.
 * @param {unknown} err @param {string} key
 */
function redact(err, key) {
  const message = err instanceof Error ? err.message : String(err);
  return new Error(message.split(key).join('***'));
}
