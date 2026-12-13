import { describe, it, expect, vi } from 'vitest';
import { createApp } from '../../../server/app.js';
import { UpstreamProvider } from '../../../server/providers/UpstreamProvider.js';
import { MockProvider } from '../../../src/data/MockProvider.js';
import { HttpProvider } from '../../../src/data/HttpProvider.js';
import { loadSnapshot } from '../../../src/data/loadSnapshot.js';
import {
  NetworkError,
  NotImplementedError,
  ProviderError,
  RateLimitError,
  UnknownTickerError,
} from '../../../src/data/errors.js';

/** Upstream backed by the mock fixtures. */
class FixtureUpstream extends UpstreamProvider {
  constructor() {
    super();
    this.mock = new MockProvider();
    for (const m of [
      'getQuote',
      'getQuotes',
      'getProfile',
      'getIncomeStatements',
      'getBalanceSheets',
      'getCashFlows',
      'getEstimates',
      'getPeers',
      'getPriceHistory',
    ]) {
      this[m] = (...args) => this.mock[m](...args);
    }
  }
  get name() {
    return 'fixtures';
  }
  async search(q) {
    return this.mock
      .tickers()
      .filter((t) => t.includes(q.toUpperCase()))
      .map((t) => ({ ticker: t, name: t }));
  }
  status() {
    return { callsToday: 0 };
  }
}

const app = createApp({ upstream: new FixtureUpstream() });
const get = (path) => app.request(path);

describe('UpstreamProvider (abstract)', () => {
  it('cannot be instantiated and requires name/search', async () => {
    expect(() => new UpstreamProvider()).toThrow(TypeError);
    class Bare extends UpstreamProvider {}
    const b = new Bare();
    expect(() => b.name).toThrow(NotImplementedError);
    await expect(b.search('x')).rejects.toBeInstanceOf(NotImplementedError);
    expect(b.status()).toEqual({});
  });
});

describe('proxy app', () => {
  it('reports health', async () => {
    const res = await get('/api/health');
    expect(await res.json()).toEqual({
      ok: true,
      provider: 'fixtures',
      configured: true,
      error: null,
      usage: { callsToday: 0 },
    });
  });

  it('serves each resource', async () => {
    expect((await (await get('/api/quote/NVRK%20B')).json()).ticker).toBe('NVRK B');
    expect((await (await get('/api/profile/nvrk-b')).json()).name).toBe('Nordverk Industri AB');
    expect(await (await get('/api/income/NVRK%20B?period=ttm&limit=1')).json()).toHaveLength(1);
    expect(await (await get('/api/balance/NVRK%20B?period=quarter')).json()).toHaveLength(1);
    expect(await (await get('/api/cashflow/NVRK%20B')).json()).toHaveLength(10);
    expect((await (await get('/api/estimates/MOLN')).json()).source).toBe('none');
    expect(await (await get('/api/peers/STAL%20B')).json()).toEqual(['MALM', 'JERN B']);
    expect((await (await get('/api/prices/NVRK%20B?years=1')).json()).length).toBeGreaterThan(10);
  });

  it('batches quotes and searches', async () => {
    const quotes = (await (await get('/api/quotes?tickers=NVRK%20B,MOLN,NOPE')).json()).quotes;
    expect(quotes.map((q) => q.ticker)).toEqual(['NVRK B', 'MOLN']);
    expect((await (await get('/api/quotes')).json()).quotes).toEqual([]);
    expect((await (await get('/api/search?q=nvrk')).json()).results).toEqual([
      { ticker: 'NVRK B', name: 'NVRK B' },
    ]);
    expect((await (await get('/api/search')).json()).results.length).toBeGreaterThan(0);
  });

  it('validates parameters', async () => {
    expect((await get('/api/income/NVRK%20B?period=weekly')).status).toBe(400);
    expect((await get('/api/income/NVRK%20B?limit=0')).status).toBe(400);
    expect((await get('/api/prices/NVRK%20B?years=99')).status).toBe(400);
    const many = Array.from({ length: 51 }, (_, i) => `T${i}`).join(',');
    expect((await get(`/api/quotes?tickers=${many}`)).status).toBe(400);
    expect((await get('/api/unknown/NVRK%20B')).status).toBe(404);
  });

  it('maps unknown tickers to 404 with a code', async () => {
    const res = await get('/api/quote/NOPE');
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ code: 'unknown_ticker' });
  });

  it.each([
    [new RateLimitError(5), 429],
    [new RateLimitError(null), 429],
    [new ProviderError('bad key', { status: 502 }), 502],
    [new ProviderError('gone', { status: 404 }), 404],
    [new NetworkError('down'), 502],
    [new Error('bug'), 500],
  ])('maps %s to HTTP %i', async (error, status) => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const upstream = new FixtureUpstream();
    upstream.getQuote = async () => {
      throw error;
    };
    const res = await createApp({ upstream }).request('/api/quote/X');
    expect(res.status).toBe(status);
    if (status === 429 && error.retryAfterSeconds) expect(res.headers.get('Retry-After')).toBe('5');
    if (status === 500) expect((await res.json()).error).toBe('Internal server error');
    err.mockRestore();
  });

  it('answers 503 with the config error when no upstream is configured', async () => {
    const unconfigured = createApp({ upstream: null, configError: 'API_KEY is not set.' });
    expect(await (await unconfigured.request('/api/health')).json()).toMatchObject({
      ok: false,
      configured: false,
      error: 'API_KEY is not set.',
    });
    const res = await unconfigured.request('/api/quote/X');
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'API_KEY is not set.' });
    expect((await createApp({ upstream: null }).request('/api/quote/X')).status).toBe(503);
  });

  it('round-trips through HttpProvider: browser → proxy → upstream', async () => {
    const http = new HttpProvider({
      baseUrl: 'http://localhost/api',
      fetch: (url) => app.request(String(url)),
    });
    const s = await loadSnapshot(http, 'nvrk-b', { now: new Date('2026-12-13') });
    expect(s.ticker).toBe('NVRK B');
    expect(s.history).toHaveLength(10);
    await expect(http.getQuote('NOPE')).rejects.toBeInstanceOf(UnknownTickerError);
  });
});
