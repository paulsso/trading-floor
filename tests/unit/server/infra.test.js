import { describe, it, expect, vi } from 'vitest';
import { mkdtempSync, rmSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RateLimiter } from '../../../server/providers/borsdata/RateLimiter.js';
import { BorsdataClient, DAILY_SOFT_LIMIT } from '../../../server/providers/borsdata/BorsdataClient.js';
import { TtlCache } from '../../../server/cache.js';
import { mapSector } from '../../../server/providers/borsdata/sectorMap.js';
import { createUpstream, ConfigError } from '../../../server/providers/index.js';
import { NetworkError, ProviderError, RateLimitError } from '../../../src/data/errors.js';

/** Virtual clock whose sleep advances time instantly. */
function virtualClock(start = 0) {
  const clock = { t: start, slept: [] };
  clock.now = () => clock.t;
  clock.sleep = async (ms) => {
    clock.slept.push(ms);
    clock.t += ms;
  };
  return clock;
}

describe('RateLimiter', () => {
  it('allows `limit` calls per window, then waits for the oldest to expire', async () => {
    const c = virtualClock();
    const limiter = new RateLimiter({ limit: 3, windowMs: 1000, now: c.now, sleep: c.sleep });
    for (let i = 0; i < 3; i++) await limiter.acquire();
    expect(c.t).toBe(0);
    await limiter.acquire();
    expect(c.t).toBe(1000);
    expect(c.slept).toEqual([1000]);
  });

  it('never exceeds the limit in any window under concurrency', async () => {
    const c = virtualClock();
    const limiter = new RateLimiter({ limit: 5, windowMs: 100, now: c.now, sleep: c.sleep });
    const stamps = [];
    await Promise.all(Array.from({ length: 23 }, () => limiter.acquire().then(() => stamps.push(c.t))));
    for (const t of stamps) expect(stamps.filter((s) => s > t - 100 && s <= t).length).toBeLessThanOrEqual(5);
  });

  it('defaults to 90 calls per 10 s', () => {
    const l = new RateLimiter();
    expect([l.limit, l.windowMs]).toEqual([90, 10_000]);
  });
});

describe('BorsdataClient', () => {
  const ok = (body) => new Response(JSON.stringify(body), { status: 200 });

  function make(fetchImpl, extra = {}) {
    const c = virtualClock(Date.parse('2026-12-13T10:00:00Z'));
    const fetch = vi.fn(fetchImpl);
    const client = new BorsdataClient({ apiKey: 'SECRET', fetch, now: c.now, sleep: c.sleep, ...extra });
    return { client, fetch, clock: c };
  }

  it('requires an API key', () => {
    expect(() => new BorsdataClient({ apiKey: '' })).toThrow(TypeError);
  });

  it('puts authKey (exact casing) in the query string, not a header', async () => {
    const { client, fetch } = make(async () => ok({ a: 1 }));
    expect(await client.get('/v1/instruments/1/reports', { maxYearCount: 10, skip: undefined })).toEqual({
      a: 1,
    });
    const url = new URL(String(fetch.mock.calls[0][0]));
    expect(url.origin + url.pathname).toBe('https://apiservice.borsdata.se/v1/instruments/1/reports');
    expect(url.searchParams.get('authKey')).toBe('SECRET');
    expect(url.searchParams.get('maxYearCount')).toBe('10');
    expect(url.searchParams.has('skip')).toBe(false);
  });

  it('retries 429 honouring Retry-After, then succeeds', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let n = 0;
    const { client, clock } = make(async () =>
      ++n === 1 ? new Response('', { status: 429, headers: { 'Retry-After': '3' } }) : ok({ done: true }),
    );
    expect(await client.get('/x')).toEqual({ done: true });
    expect(clock.slept).toContain(3000);
    warn.mockRestore();
  });

  it('gives up after repeated 429s with RateLimitError', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { client, fetch } = make(async () => new Response('', { status: 429 }));
    const err = await client.get('/x').catch((e) => e);
    expect(err).toBeInstanceOf(RateLimitError);
    expect(fetch).toHaveBeenCalledTimes(4);
    warn.mockRestore();
  });

  it('retries a 5xx once', async () => {
    let n = 0;
    const { client } = make(async () => (++n === 1 ? new Response('', { status: 503 }) : ok({ ok: 1 })));
    expect(await client.get('/x')).toEqual({ ok: 1 });
  });

  it('maps 401/403 to an actionable ProviderError', async () => {
    const { client } = make(async () => new Response('', { status: 403 }));
    const err = await client.get('/x').catch((e) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.message).toMatch(/API_KEY.*Pro\+/);
  });

  it('maps 404 and other errors', async () => {
    const { client } = make(async () => new Response('', { status: 404 }));
    expect((await client.get('/x').catch((e) => e)).status).toBe(404);
    const { client: c2 } = make(async () => new Response('', { status: 400 }));
    expect((await c2.get('/x').catch((e) => e)).status).toBe(502);
  });

  it('retries a network failure once, then throws NetworkError without leaking the key', async () => {
    const { client, fetch } = make(async () => {
      throw new TypeError('fetch failed for https://x?authKey=SECRET');
    });
    const err = await client.get('/x').catch((e) => e);
    expect(err).toBeInstanceOf(NetworkError);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(String(err.cause.message)).not.toContain('SECRET');
    expect(err.message).not.toContain('SECRET');
  });

  it('counts calls per UTC day, warns near the soft limit and reports via onResponse', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const seen = [];
    const { client, clock } = make(async () => ok({}), { onResponse: (p, q) => seen.push([p, q]) });
    client.callsToday = 7999;
    client.day = '2026-12-13';
    await client.get('/x', { a: 1 });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('8000 calls today'));
    expect(seen).toEqual([['/x', { a: '1' }]]);
    clock.t += 86_400_000;
    await client.get('/x');
    expect(client.stats()).toEqual({ callsToday: 1, day: '2026-12-14', dailySoftLimit: DAILY_SOFT_LIMIT });
    warn.mockRestore();
  });
});

describe('TtlCache', () => {
  it('serves hits until the TTL expires and dedupes concurrent loads', async () => {
    let t = 0;
    const cache = new TtlCache({ now: () => t });
    const load = vi.fn(async () => 'v');
    await Promise.all([cache.wrap('k', 100, load), cache.wrap('k', 100, load)]);
    await cache.wrap('k', 100, load);
    expect(load).toHaveBeenCalledTimes(1);
    t = 101;
    await cache.wrap('k', 100, load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('does not cache failures', async () => {
    const cache = new TtlCache();
    await expect(cache.wrap('k', 100, async () => Promise.reject(new Error('x')))).rejects.toThrow();
    expect(await cache.wrap('k', 100, async () => 'ok')).toBe('ok');
  });

  it('persists to disk across instances and ignores corrupt or expired files', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const dir = mkdtempSync(join(tmpdir(), 'tf-cache-'));
    try {
      let t = 0;
      await new TtlCache({ dir, now: () => t }).wrap('k', 100, async () => ({ a: 1 }));
      const second = new TtlCache({ dir, now: () => t });
      expect(second.get('k')).toEqual({ a: 1 });
      t = 200;
      expect(new TtlCache({ dir, now: () => t }).get('k')).toBeUndefined();
      const [file] = readdirSync(dir);
      writeFileSync(join(dir, file), '{corrupt');
      expect(new TtlCache({ dir, now: () => 0 }).get('k')).toBeUndefined();
      expect(new TtlCache({ dir }).get('missing')).toBeUndefined();
    } finally {
      rmSync(dir, { recursive: true, force: true });
      warn.mockRestore();
    }
  });

  it('survives an unwritable directory', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const dir = mkdtempSync(join(tmpdir(), 'tf-cache-'));
    const cache = new TtlCache({ dir });
    rmSync(dir, { recursive: true, force: true });
    expect(() => cache.set('k', 1, 100)).not.toThrow();
    expect(cache.get('k')).toBe(1);
    warn.mockRestore();
  });
});

describe('mapSector', () => {
  it.each([
    ['Industri', 'Maskiner', 'Industrials'],
    ['Finans & Fastighet', 'Banker', 'Financials'],
    ['Finans & Fastighet', 'Fastighetsbolag', 'Real Estate'],
    ['Finans & Fastighet', 'Investmentbolag', 'Financials'],
    ['Sällanköpsvaror', 'Fordon', 'Autos'],
    ['Råvaror', 'Stål', 'Materials'],
    ['Energi', 'Olja & Gas', 'Energy'],
    ['Informationsteknik', 'Mjukvara', 'Technology'],
    ['Hälsovård', null, 'Health Care'],
    ['Dagligvaror', null, 'Consumer Staples'],
    ['Kraftförsörjning', null, 'Utilities'],
    ['Telekommunikation', null, 'Communication Services'],
    ['Something new', null, 'Something new'],
    [null, null, 'Unknown'],
  ])('%s / %s → %s', (sector, branch, expected) => {
    expect(mapSector(sector, branch)).toBe(expected);
  });
});

describe('createUpstream', () => {
  it('builds the Börsdata adapter when a key is set', () => {
    const up = createUpstream({ API_PROVIDER: 'borsdata', API_KEY: 'k', MARKET_COUNTRY: 'Sweden' });
    expect(up.name).toBe('borsdata');
  });

  it('defaults to borsdata and explains a missing key', () => {
    expect(() => createUpstream({})).toThrow(ConfigError);
    expect(() => createUpstream({})).toThrow(/API_KEY/);
  });

  it('rejects unknown providers', () => {
    expect(() => createUpstream({ API_PROVIDER: 'nope', API_KEY: 'k' })).toThrow(/Unknown API_PROVIDER/);
  });

  it('enables the disk cache when a directory is given', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tf-up-'));
    try {
      createUpstream({ API_KEY: 'k' }, { cacheDir: dir });
      expect(readdirSync(dir)).toContain('borsdata');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
