import { describe, it, expect, vi } from 'vitest';
import { NotImplementedError, UnknownInstrumentError } from '@tf/core';
import { DataProvider, MockProvider, CachedProvider, FIXTURES } from '../src/index.js';

const DERIVE = { includeLeasesInDebt: true, fallbackTaxRate: 0.206, maxTaxRate: 0.5 };
const mock = new MockProvider({ deriveOptions: DERIVE });

describe('DataProvider (abstract)', () => {
  it('cannot be instantiated; every method must be overridden', async () => {
    expect(() => new DataProvider()).toThrow(TypeError);
    class Bare extends DataProvider {}
    const b = new Bare();
    for (const m of [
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
    ]) {
      await expect(b[m]('x')).rejects.toBeInstanceOf(NotImplementedError);
    }
  });
});

describe('fixtures', () => {
  it('cover the watchlist and every spec §12 archetype', () => {
    const ids = FIXTURES.flatMap((f) => f.instruments.map((i) => i.id));
    expect(ids).toEqual(
      expect.arrayContaining([
        'volv-b',
        'volv-a',
        'eric-b',
        'saab-b',
        'fjbk-a',
        'invh-b',
        'stad-b',
        'nskg',
        'stal-b',
        'moln',
        'nvrk-b',
      ]),
    );
    const real = FIXTURES.filter((f) => f.entity.lei);
    expect(real.map((f) => f.entity.name)).toEqual([
      'AB Volvo',
      'Telefonaktiebolaget LM Ericsson',
      'Saab AB',
    ]);
    for (const f of FIXTURES) expect(f.dataNote).toBeTruthy();
  });
});

describe('MockProvider', () => {
  it('searches by name, ticker and ISIN', async () => {
    expect((await mock.searchInstruments('volvo')).map((s) => s.ticker)).toEqual(['VOLV A', 'VOLV B']);
    expect((await mock.searchInstruments('saab b'))[0]).toMatchObject({
      instrumentId: 'saab-b',
      sector: 'industrials',
      currency: 'SEK',
    });
    expect((await mock.searchInstruments('SE0000108656')).map((s) => s.ticker)).toEqual(['ERIC B']);
    expect(await mock.searchInstruments('  ')).toEqual([]);
    expect(await mock.searchInstruments('a', { limit: 2 })).toHaveLength(2);
  });

  it('unknown instruments throw UnknownInstrumentError', async () => {
    await expect(mock.getSnapshot('nope')).rejects.toBeInstanceOf(UnknownInstrumentError);
    await expect(mock.getHoldings('nope')).rejects.toBeInstanceOf(UnknownInstrumentError);
  });

  it('builds a snapshot from real ESEF facts with provenance and derived concepts', async () => {
    const s = await mock.getSnapshot('volv-b');
    expect(s).toMatchObject({
      instrumentId: 'volv-b',
      entityId: '549300HGV012CNC8JD22',
      ticker: 'VOLV B',
      isin: 'SE0000115446',
      currency: 'SEK',
      price: 341.1,
      priceDate: '2026-12-11',
      sector: { sectorId: 'industrials', branchId: 'heavy_vehicles' },
      fundamentalsAsOf: { periodEnd: '2025-12-31', label: 'FY2025' },
    });
    expect(s.r12.revenue).toMatchObject({
      value: 479183e6,
      method: 'xbrl',
      confidence: 0.99,
      factIds: ['549300HGV012CNC8JD22:revenue:FY2025'],
    });
    expect(s.r12.eps_basic.value).toBe(16.94);
    expect(s.r12YearAgo.eps_basic.value).toBe(24.78);
    expect(s.latest.shares_outstanding.value).toBe(Math.round(34456e6 / 16.94));
    expect(s.derived.ebitda.value).toBeNull(); // D&A not tagged
    expect(s.derived.fcf.value).toBe(45595e6 - 18344e6 - 7786e6);
    expect(s.marketCap).toBeCloseTo(341.1 * s.latest.shares_outstanding.value);
    expect(s.warnings).toContain('approximate market cap: share classes priced alike');
    expect(s.shareClasses.map((c) => c.ticker)).toEqual(['VOLV B', 'VOLV A']);
  });

  it('single-class companies get no approximation warning', async () => {
    const s = await mock.getSnapshot('saab-b');
    expect(s.warnings).not.toContain('approximate market cap: share classes priced alike');
    expect(s.r12.eps_basic.value).toBe(11.77);
  });

  it('market cap sums classes when per-class counts are known; P/E follows the selected class', async () => {
    const base = FIXTURES.find((f) => f.entity.id === '549300HGV012CNC8JD22');
    const fixture = structuredClone(base);
    fixture.instruments[0].shares = 1_800_000_000;
    fixture.instruments[1].shares = 234_000_000;
    const p = new MockProvider({ fixtures: [fixture], deriveOptions: DERIVE });
    const b = await p.getSnapshot('volv-b');
    const a = await p.getSnapshot('volv-a');
    expect(b.marketCap).toBe(a.marketCap);
    expect(b.marketCap).toBeCloseTo(341.1 * 1.8e9 + 341.6 * 0.234e9);
    expect(b.warnings).not.toContain('approximate market cap: share classes priced alike');
    expect(a.price).not.toBe(b.price);
  });

  it('history: one point per fiscal year with the class average close', async () => {
    const h = await mock.getHistory('saab-b', { years: 3 });
    expect(h.map((p) => p.fiscalYear)).toEqual([2023, 2024, 2025]);
    expect(h[0].avgPrice).toBe(140.76);
    expect(h[0].facts.eps_basic.value).toBe(6.36); // split-adjusted 25.44 / 4
    expect(h[2].derived.fcf.value).toBe(12105e6 - 6112e6 - 379e6);
    expect((await mock.getHistory('volv-a')).every((p) => p.avgPrice === null)).toBe(true);
  });

  it('price history, peers, calendar, holdings, instrument', async () => {
    const prices = await mock.getPriceHistory('volv-b');
    expect(prices.at(-1)).toEqual({ date: '2026-12-11', close: 341.1 });
    expect(await mock.getPriceHistory('volv-b', { from: '2025-01-01', to: '2025-12-31' })).toEqual([
      { date: '2025-06-30', close: 281.13 },
    ]);
    expect(await mock.getPeers('nvrk-b')).toEqual(['mask-a', 'tryk-b', 'verk']);
    expect(await mock.getPeers('nvrk-b', { limit: 1 })).toEqual(['mask-a']);
    expect(await mock.getPeers('volv-b')).toEqual([]);
    expect(await mock.getCalendar('volv-b')).toEqual({ nextReport: null, nextExDividend: null });
    expect(await mock.getCalendar('fjbk-a')).toEqual({
      nextReport: '2027-02-04',
      nextExDividend: '2027-04-28',
    });
    expect(await mock.getHoldings('549300HGV012CNC8JD22')).toEqual({
      insider: [],
      shorts: [],
      shareCounts: [],
    });
    expect(await mock.getHoldings('mock-fjbk-a')).toEqual({ insider: [], shorts: [], shareCounts: [] });
    const inst = await mock.getInstrument('volv-a');
    expect(inst.entity.name).toBe('AB Volvo');
    expect(inst.shareClasses.map((c) => c.ticker)).toEqual(['VOLV B', 'VOLV A']);
    expect((await mock.getInstrument('moln')).calendar.nextExDividend).toBeNull();
  });

  it('fact provenance points at the ESEF filing and element', async () => {
    const [v] = await mock.getFactProvenance('549300HGV012CNC8JD22', 'revenue', 'FY2025');
    expect(v).toMatchObject({
      factId: '549300HGV012CNC8JD22:revenue:FY2025',
      value: 479183e6,
      method: 'xbrl',
      status: 'accepted',
      source: {
        label: 'ESEF annual report 2025',
        filing: '549300HGV012CNC8JD22-2025-12-31-ESEF-SE-0',
        elements: ['ifrs-full:Revenue'],
      },
    });
    expect(v.source.url).toMatch(/^https:\/\/filings\.xbrl\.org\//);
    expect(await mock.getFactProvenance('549300HGV012CNC8JD22', 'revenue', 'FY1999')).toEqual([]);
    expect(await mock.getFactProvenance('549300HGV012CNC8JD22', 'nope', 'FY2025')).toEqual([]);
  });

  it('lists instruments by universe filter', async () => {
    expect(await mock.listInstruments({ branch: 'machinery' })).toEqual([
      'nvrk-b',
      'mask-a',
      'tryk-b',
      'verk',
    ]);
    expect(await mock.listInstruments({ sector: 'industrials', segment: 'large' })).toEqual([
      'volv-b',
      'volv-a',
      'saab-b',
      'nvrk-b',
    ]);
    expect((await mock.listInstruments()).length).toBe(14);
  });
});

describe('CachedProvider', () => {
  const make = (opts = {}) => {
    let now = 0;
    const inner = new MockProvider({ deriveOptions: DERIVE });
    const cached = new CachedProvider(inner, { ttlMs: 1000, clock: () => now, ...opts });
    return { inner, cached, tick: (ms) => (now += ms) };
  };

  it('second call within the TTL does not hit the inner provider', async () => {
    const { inner, cached } = make();
    const spy = vi.spyOn(inner, 'getSnapshot');
    await cached.getSnapshot('volv-b');
    await cached.getSnapshot('volv-b');
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('a call after the TTL expires hits the inner provider', async () => {
    const { inner, cached, tick } = make();
    const spy = vi.spyOn(inner, 'getPeers');
    await cached.getPeers('nvrk-b');
    tick(1001);
    await cached.getPeers('nvrk-b');
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('concurrent calls share one promise; failures are not cached', async () => {
    const { inner, cached } = make();
    const spy = vi.spyOn(inner, 'getHistory');
    await Promise.all([cached.getHistory('saab-b'), cached.getHistory('saab-b')]);
    expect(spy).toHaveBeenCalledTimes(1);
    await expect(cached.getSnapshot('nope')).rejects.toThrow();
    await Promise.resolve();
    expect(cached.size).toBe(1);
  });

  it('evicts least-recently-used entries beyond maxEntries, and clear() empties it', async () => {
    const { inner, cached } = make({ maxEntries: 2 });
    const spy = vi.spyOn(inner, 'getCalendar');
    await cached.getCalendar('volv-b');
    await cached.getCalendar('saab-b');
    await cached.getCalendar('volv-b'); // refresh volv-b
    await cached.getCalendar('eric-b'); // evicts saab-b
    await cached.getCalendar('volv-b');
    expect(spy).toHaveBeenCalledTimes(3);
    expect(cached.size).toBe(2);
    cached.clear();
    expect(cached.size).toBe(0);
  });

  it('keys include arguments', async () => {
    const { inner, cached } = make();
    const spy = vi.spyOn(inner, 'getHistory');
    await cached.getHistory('saab-b', { years: 2 });
    await cached.getHistory('saab-b', { years: 3 });
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
