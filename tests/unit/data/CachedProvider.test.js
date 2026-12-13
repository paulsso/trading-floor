import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CachedProvider, DEFAULT_TTL } from '../../../src/data/CachedProvider.js';
import { MockProvider } from '../../../src/data/MockProvider.js';

/** In-memory Storage stand-in. */
function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    map,
  };
}

const throwingStorage = {
  getItem() {
    throw new Error('SecurityError');
  },
  setItem() {
    throw new Error('QuotaExceededError');
  },
  removeItem() {
    throw new Error('SecurityError');
  },
};

describe('CachedProvider', () => {
  let inner;
  let clock;
  beforeEach(() => {
    inner = new MockProvider();
    clock = 1_000_000;
  });
  const make = (storage = memoryStorage()) => new CachedProvider(inner, { storage, now: () => clock });

  it('second call within the TTL does not hit the inner provider', async () => {
    const spy = vi.spyOn(inner, 'getQuote');
    const p = make();
    await p.getQuote('NVRK B');
    await p.getQuote('nvrk-b');
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('call after the TTL expires hits the inner provider', async () => {
    const spy = vi.spyOn(inner, 'getQuote');
    const p = make();
    await p.getQuote('NVRK B');
    clock += DEFAULT_TTL.quote + 1;
    await p.getQuote('NVRK B');
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('a localStorage failure falls back to memory without throwing', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const spy = vi.spyOn(inner, 'getProfile');
    const p = make(/** @type {any} */ (throwingStorage));
    await expect(p.getProfile('NVRK B')).resolves.toMatchObject({ ticker: 'NVRK B' });
    await p.getProfile('NVRK B');
    expect(spy).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('persists to storage so a new instance reuses it', async () => {
    const storage = memoryStorage();
    await make(storage).getIncomeStatements('NVRK B', { period: 'annual', limit: 2 });
    const spy = vi.spyOn(inner, 'getIncomeStatements');
    const again = await make(storage).getIncomeStatements('NVRK B', { limit: 2, period: 'annual' });
    expect(again).toHaveLength(2);
    expect(spy).not.toHaveBeenCalled();
  });

  it('removes expired storage entries', async () => {
    const storage = memoryStorage();
    await make(storage).getPeers('NVRK B');
    clock += DEFAULT_TTL.peers + 1;
    const spy = vi.spyOn(inner, 'getPeers');
    await make(storage).getPeers('NVRK B');
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('shares one in-flight request between concurrent callers', async () => {
    const spy = vi.spyOn(inner, 'getEstimates');
    const p = make();
    await Promise.all([p.getEstimates('MOLN'), p.getEstimates('MOLN')]);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('does not cache failures', async () => {
    const p = make();
    await expect(p.getQuote('NOPE')).rejects.toThrow();
    const spy = vi.spyOn(inner, 'getQuote');
    await expect(p.getQuote('NOPE')).rejects.toThrow();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('getQuotes only fetches tickers missing from the cache, in one batch', async () => {
    const p = make();
    await p.getQuote('NVRK B');
    const spy = vi.spyOn(inner, 'getQuotes');
    const quotes = await p.getQuotes(['NVRK B', 'mask-a', 'NOPE', 'MASK A']);
    expect(spy).toHaveBeenCalledWith(['MASK A', 'NOPE']);
    expect(quotes.map((q) => q.ticker)).toEqual(['NVRK B', 'MASK A']);
    spy.mockClear();
    await p.getQuotes(['MASK A']);
    expect(spy).not.toHaveBeenCalled();
  });

  it('caches every resource type', async () => {
    const p = make();
    await p.getBalanceSheets('NVRK B');
    await p.getCashFlows('NVRK B');
    await p.getPriceHistory('NVRK B', { years: 1 });
    const spies = ['getBalanceSheets', 'getCashFlows', 'getPriceHistory'].map((m) => vi.spyOn(inner, m));
    await p.getBalanceSheets('NVRK B');
    await p.getCashFlows('NVRK B');
    await p.getPriceHistory('NVRK B', { years: 1 });
    for (const s of spies) expect(s).not.toHaveBeenCalled();
  });

  it('works with no storage at all', async () => {
    const p = new CachedProvider(inner, { storage: null });
    await expect(p.getQuote('NVRK B')).resolves.toBeTruthy();
  });

  it('uses global localStorage by default when present', async () => {
    const storage = memoryStorage();
    vi.stubGlobal('localStorage', storage);
    await new CachedProvider(inner).getQuote('NVRK B');
    expect([...storage.map.keys()].some((k) => k.startsWith('tf:v1:quote:'))).toBe(true);
    vi.unstubAllGlobals();
  });
});
