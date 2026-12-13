import { describe, it, expect, vi } from 'vitest';
import { HttpProvider } from '../../../src/data/HttpProvider.js';
import { NetworkError, ProviderError, RateLimitError, UnknownTickerError } from '../../../src/data/errors.js';
import { createProvider } from '../../../src/data/createProvider.js';
import { CachedProvider } from '../../../src/data/CachedProvider.js';

/** @param {number} status @param {unknown} body @param {Record<string,string>} [headers] */
const respond = (status, body, headers = {}) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers });

function provider(handler) {
  const fetch = vi.fn(async (url) => handler(String(url)));
  return { p: new HttpProvider({ baseUrl: '/api/', fetch }), fetch };
}

describe('HttpProvider', () => {
  it('builds resource URLs with an encoded, normalized ticker and query', async () => {
    const { p, fetch } = provider(() => respond(200, []));
    await p.getIncomeStatements('volv-b', { period: 'ttm', limit: 1 });
    expect(fetch.mock.calls[0][0]).toBe('/api/income/VOLV%20B?period=ttm&limit=1');
  });

  it.each([
    ['getQuote', '/api/quote/X'],
    ['getProfile', '/api/profile/X'],
    ['getBalanceSheets', '/api/balance/X'],
    ['getCashFlows', '/api/cashflow/X'],
    ['getEstimates', '/api/estimates/X'],
    ['getPeers', '/api/peers/X'],
    ['getPriceHistory', '/api/prices/X'],
  ])('%s → %s', async (method, url) => {
    const { p, fetch } = provider(() => respond(200, { ok: true }));
    await p[method]('x');
    expect(fetch.mock.calls[0][0]).toBe(url);
  });

  it('batches quotes', async () => {
    const { p, fetch } = provider(() => respond(200, { quotes: [{ ticker: 'A' }] }));
    expect(await p.getQuotes(['a', 'b c'])).toEqual([{ ticker: 'A' }]);
    expect(fetch.mock.calls[0][0]).toBe('/api/quotes?tickers=A%2CB+C');
    expect(await p.getQuotes([])).toEqual([]);
  });

  it('maps 404 unknown_ticker to UnknownTickerError', async () => {
    const { p } = provider(() => respond(404, { error: 'x', code: 'unknown_ticker' }));
    await expect(p.getQuote('nope')).rejects.toBeInstanceOf(UnknownTickerError);
  });

  it('maps 429 to RateLimitError with Retry-After', async () => {
    const { p } = provider(() => respond(429, { error: 'slow' }, { 'Retry-After': '7' }));
    const err = await p.getQuote('x').catch((e) => e);
    expect(err).toBeInstanceOf(RateLimitError);
    expect(err.retryAfterSeconds).toBe(7);
  });

  it('maps 429 without a usable Retry-After', async () => {
    const { p } = provider(() => respond(429, 'not json'));
    const err = await p.getQuote('x').catch((e) => e);
    expect(err.retryAfterSeconds).toBeNull();
  });

  it('maps other errors to ProviderError with the server message', async () => {
    const { p } = provider(() => respond(503, { error: 'API_KEY is not set.' }));
    const err = await p.getQuote('x').catch((e) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.message).toBe('API_KEY is not set.');
    expect(err.status).toBe(503);
  });

  it('uses a generic message for non-JSON errors', async () => {
    const { p } = provider(() => respond(500, '<html>'));
    await expect(p.getQuote('x')).rejects.toThrow('Data service error (HTTP 500).');
  });

  it('maps fetch failures to NetworkError', async () => {
    const p = new HttpProvider({ fetch: vi.fn().mockRejectedValue(new TypeError('Failed to fetch')) });
    await expect(p.getQuote('x')).rejects.toBeInstanceOf(NetworkError);
  });
});

describe('createProvider', () => {
  it('defaults to a cached mock provider', async () => {
    const p = createProvider();
    expect(p).toBeInstanceOf(CachedProvider);
    expect(p.inner.constructor.name).toBe('MockProvider');
  });

  it('builds a cached HttpProvider for "http"', () => {
    expect(createProvider('http').inner).toBeInstanceOf(HttpProvider);
  });
});
