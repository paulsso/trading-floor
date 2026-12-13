import { describe, it, expect, vi } from 'vitest';
import { BorsdataProvider, mapReport, toQuote } from '../../../server/providers/borsdata/BorsdataProvider.js';
import { TtlCache } from '../../../server/cache.js';
import { UnknownTickerError } from '../../../src/data/errors.js';
import { loadSnapshot } from '../../../src/data/loadSnapshot.js';
import { fakeClient, report, KPI_META } from './fakeBorsdata.js';

const NOW = Date.parse('2026-12-13T12:00:00Z');

function make(overrides, opts = {}) {
  const client = fakeClient(overrides);
  const provider = new BorsdataProvider({
    client: /** @type {any} */ (client),
    cache: new TtlCache({ now: () => NOW }),
    now: () => NOW,
    ...opts,
  });
  return { provider, client };
}

describe('mapReport', () => {
  it('scales millions, derives gross debt and capex, keeps per-share values as-is', () => {
    const s = mapReport(report(2025, 5), 'annual', new Map([['2025:5', 210e6]]));
    expect(s).toMatchObject({
      period: 'annual',
      fiscalYear: 2025,
      fiscalQuarter: null,
      endDate: '2025-12-31',
      reportDate: '2026-02-10',
      revenue: 1000e6,
      ebitda: 210e6,
      ebit: 150e6,
      pretaxIncome: 125e6,
      netIncome: 100e6,
      eps: 5,
      dividendsPerShare: 2,
      sharesOutstanding: 20e6,
      totalDebt: 300e6, // net debt 250 + cash 50
      cashAndEquivalents: 50e6,
      totalEquity: 400e6,
      operatingCashFlow: 180e6,
      freeCashFlow: 150e6,
      capex: -30e6,
    });
  });

  it('uses net sales when revenues are missing and nulls what cannot be derived', () => {
    const s = mapReport(
      report(2026, 3, { revenues: null, net_Debt: null, free_Cash_Flow: null, report_Date: null }),
      'ttm',
      new Map(),
    );
    expect(s.revenue).toBe(990e6);
    expect(s.fiscalQuarter).toBe(3);
    expect(s.totalDebt).toBeNull();
    expect(s.capex).toBeNull();
    expect(s.ebitda).toBeNull();
    expect(s.reportDate).toBeNull();
  });
});

describe('toQuote', () => {
  it('computes day change from the last two closes', () => {
    const q = toQuote(/** @type {any} */ ({ ticker: 'volv b', stockPriceCurrency: 'SEK' }), [
      { d: '2026-12-10T00:00:00', c: 100 },
      { d: '2026-12-11T00:00:00', c: 102 },
    ]);
    expect(q).toEqual({
      ticker: 'VOLV B',
      price: 102,
      previousClose: 100,
      change: 2,
      changePercent: 0.02,
      currency: 'SEK',
      asOf: '2026-12-11',
    });
  });

  it('handles a single close or none', () => {
    expect(toQuote(/** @type {any} */ ({ ticker: 'X' }), [{ d: '2026-12-11', c: 5 }])).toMatchObject({
      price: 5,
      change: null,
      changePercent: null,
      currency: 'SEK',
    });
    expect(toQuote(/** @type {any} */ ({ ticker: 'X' }), [])).toMatchObject({ price: null, asOf: null });
  });
});

describe('BorsdataProvider', () => {
  it('resolves tickers in any spelling and rejects unknown, foreign and non-share instruments', async () => {
    const { provider } = make();
    expect((await provider.getProfile('nvrk-b')).ticker).toBe('NVRK B');
    await expect(provider.getProfile('NOPE')).rejects.toBeInstanceOf(UnknownTickerError);
    await expect(provider.getProfile('NORX')).rejects.toBeInstanceOf(UnknownTickerError); // Norway
    await expect(provider.getProfile('NVRK PREF')).rejects.toBeInstanceOf(UnknownTickerError); // pref share
  });

  it('can be pointed at another Nordic country', async () => {
    const { provider } = make({}, { country: 'Norway' });
    expect((await provider.getProfile('NORX')).country).toBe('Norway');
  });

  it('falls back to all instruments when the country is not found', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { provider } = make({}, { country: 'Atlantis' });
    expect((await provider.getProfile('NORX')).ticker).toBe('NORX');
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('maps sectors by name, branch first', async () => {
    const { provider } = make();
    expect(await provider.getProfile('NVRK B')).toMatchObject({
      sector: 'Industrials',
      industry: 'Maskiner',
    });
    expect((await provider.getProfile('FJBK A')).sector).toBe('Financials');
    expect((await provider.getProfile('FAST')).sector).toBe('Real Estate');
    expect((await provider.getProfile('TRYK B')).reportCurrency).toBe('EUR');
  });

  it('returns statements per period, newest first, with EBITDA from the KPI endpoint', async () => {
    const { provider } = make();
    const annual = await provider.getIncomeStatements('NVRK B', { period: 'annual' });
    expect(annual.map((s) => s.fiscalYear)).toEqual([2025, 2024]);
    expect(annual[0].ebitda).toBe(210e6);
    expect(annual[1].ebitda).toBeNull();

    const ttm = await provider.getIncomeStatements('NVRK B', { period: 'ttm', limit: 1 });
    expect(ttm).toHaveLength(1);
    expect(ttm[0]).toMatchObject({ fiscalYear: 2026, fiscalQuarter: 3, eps: 5.2, ebitda: 220e6 });

    const q = await provider.getBalanceSheets('NVRK B', { period: 'quarter', limit: 1 });
    expect(q[0].totalEquity).toBe(420e6);
    expect(q[0]).not.toHaveProperty('ebitda');

    const cf = await provider.getCashFlows('NVRK B');
    expect(cf[0]).toMatchObject({ period: 'annual', capex: -30e6 });
  });

  it('fetches the combined reports once and serves all statement types from cache', async () => {
    const { provider, client } = make();
    await provider.getIncomeStatements('NVRK B', { period: 'ttm' });
    await provider.getBalanceSheets('NVRK B', { period: 'quarter' });
    await provider.getCashFlows('NVRK B', { period: 'annual' });
    expect(client.calls.filter((c) => c.path === '/v1/instruments/1/reports')).toHaveLength(1);
  });

  it('falls back to the documented EBITDA KPI id when metadata has no match', async () => {
    const { provider, client } = make({
      '/v1/instruments/kpis/metadata': { kpiHistoryMetadatas: [KPI_META.kpiHistoryMetadatas[0]] },
    });
    await provider.getIncomeStatements('NVRK B');
    expect(client.calls.some((c) => c.path === '/v1/instruments/1/kpis/54/year/mean/history')).toBe(true);
  });

  it('treats a failing EBITDA lookup as missing data, not an error', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { provider } = make({ '/v1/instruments/1/kpis/54/year/mean/history': new Error('403') });
    const annual = await provider.getIncomeStatements('NVRK B');
    expect(annual[0].ebitda).toBeNull();
    expect(annual[0].revenue).toBe(1000e6);
    warn.mockRestore();
  });

  it('batches quotes in one array call and skips unknown tickers', async () => {
    const { provider, client } = make();
    const quotes = await provider.getQuotes(['NVRK B', 'mask-a', 'NOPE']);
    expect(quotes.map((q) => [q.ticker, q.price, q.previousClose])).toEqual([
      ['NVRK B', 102, 100],
      ['MASK A', 49, 50],
    ]);
    const priceCalls = client.calls.filter((c) => c.path === '/v1/instruments/stockprices');
    expect(priceCalls).toHaveLength(1);
    expect(priceCalls[0].query).toMatchObject({ instList: '1,2', from: '2026-11-29' });
  });

  it('getQuote throws for unknown tickers', async () => {
    const { provider } = make();
    expect((await provider.getQuote('NVRK B')).price).toBe(102);
    await expect(provider.getQuote('NOPE')).rejects.toBeInstanceOf(UnknownTickerError);
  });

  it('returns sorted, cleaned price history', async () => {
    const { provider, client } = make();
    const history = await provider.getPriceHistory('NVRK B', { years: 2 });
    expect(history).toEqual([
      { date: '2024-12-30', close: 80 },
      { date: '2025-12-30', close: 95 },
    ]);
    expect(client.calls.at(-1).query.from).toBe('2024-12-13');
  });

  it('has no analyst estimates', async () => {
    const { provider } = make();
    expect(await provider.getEstimates('NVRK B')).toEqual({
      forwardEps: null,
      epsGrowthRate: null,
      source: 'none',
    });
  });

  it('picks peers from the same branch and country, closest market cap first', async () => {
    const { provider } = make();
    // NVRK B: 102 × 20M = 2.04B. MASK A: 49 × 30M = 1.47B. TRYK B: 300 × 8M = 2.4B. TINY: 5 × 0.1M.
    expect(await provider.getPeers('NVRK B')).toEqual(['TRYK B', 'MASK A', 'TINY']);
  });

  it('searches by ticker and name, best match first', async () => {
    const { provider } = make();
    expect((await provider.search('nvrk b')).map((r) => r.ticker)).toEqual(['NVRK B']);
    expect((await provider.search('mask')).map((r) => r.ticker)).toEqual(['MASK A', 'TINY']);
    expect(await provider.search('  ')).toEqual([]);
  });

  it('reports usage without secrets', () => {
    const { provider } = make();
    expect(provider.name).toBe('borsdata');
    expect(provider.status()).toMatchObject({ country: 'sweden', dailySoftLimit: 10000 });
  });

  it('feeds loadSnapshot end to end', async () => {
    const { provider } = make();
    const s = await loadSnapshot(provider, 'NVRK B', { now: new Date(NOW) });
    expect(s).toMatchObject({
      ticker: 'NVRK B',
      sector: 'Industrials',
      price: 102,
      sharesOutstanding: 20e6,
      marketCap: 2040e6,
    });
    expect(s.ttm).toMatchObject({ eps: 5.2, ebitda: 220e6, revenue: 1000e6 });
    expect(s.ttm.taxRate).toBeCloseTo(0.2);
    expect(s.balance).toMatchObject({ totalEquity: 420e6, bookValuePerShare: 21 });
    expect(s.history.map((h) => [h.fiscalYear, h.price])).toEqual([
      [2024, 80],
      [2025, 95],
    ]);
    expect(s.estimates).toMatchObject({ source: 'historical' });
    expect(s.estimates.epsGrowthRate).toBeCloseTo(5 / 4.5 - 1);
  });
});
