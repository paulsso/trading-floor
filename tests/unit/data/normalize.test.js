import { describe, it, expect, vi } from 'vitest';
import {
  normalize,
  num,
  effectiveTaxRate,
  historicalEpsGrowth,
  closeOnOrBefore,
} from '../../../src/data/normalize.js';
import { loadSnapshot } from '../../../src/data/loadSnapshot.js';
import { MockProvider } from '../../../src/data/MockProvider.js';

const NOW = new Date('2026-12-13T12:00:00Z');
const provider = new MockProvider();

/** Minimal valid input; override pieces per test. */
function input(overrides = {}) {
  return {
    quote: {
      ticker: 'X',
      price: 100,
      previousClose: 99,
      change: 1,
      changePercent: 0.01,
      currency: 'SEK',
      asOf: '2026-12-11',
    },
    profile: {
      ticker: 'X',
      name: 'X AB',
      sector: 'Industrials',
      industry: null,
      exchange: null,
      country: null,
      currency: 'SEK',
      reportCurrency: 'SEK',
    },
    ttmIncome: [
      {
        period: 'ttm',
        fiscalYear: 2026,
        fiscalQuarter: 3,
        endDate: '2026-09-30',
        reportDate: null,
        revenue: 1000,
        ebitda: 200,
        ebit: 150,
        pretaxIncome: 125,
        netIncome: 100,
        eps: 5,
        dividendsPerShare: 2,
        sharesOutstanding: 20,
      },
    ],
    ttmCashFlow: [
      {
        period: 'ttm',
        fiscalYear: 2026,
        fiscalQuarter: 3,
        endDate: '2026-09-30',
        reportDate: null,
        operatingCashFlow: 180,
        capex: -30,
      },
    ],
    quarterBalance: [
      {
        period: 'quarter',
        fiscalYear: 2026,
        fiscalQuarter: 3,
        endDate: '2026-09-30',
        reportDate: null,
        totalDebt: 300,
        cashAndEquivalents: 50,
        totalEquity: 400,
        sharesOutstanding: 20,
      },
    ],
    annualIncome: [],
    annualBalance: [],
    annualCashFlow: [],
    estimates: null,
    priceHistory: [],
    now: NOW,
    ...overrides,
  };
}

describe('normalize helpers', () => {
  it('num keeps finite numbers only', () => {
    expect(num(1.5)).toBe(1.5);
    expect(num(0)).toBe(0);
    expect(num(NaN)).toBeNull();
    expect(num(Infinity)).toBeNull();
    expect(num('3')).toBeNull();
    expect(num(undefined)).toBeNull();
  });

  it('effectiveTaxRate needs positive pre-tax income', () => {
    expect(effectiveTaxRate(125, 100)).toBeCloseTo(0.2);
    expect(effectiveTaxRate(0, 100)).toBeNull();
    expect(effectiveTaxRate(-10, -12)).toBeNull();
    expect(effectiveTaxRate(null, 1)).toBeNull();
  });

  it('historicalEpsGrowth is a CAGR over up to 5 years with positive endpoints', () => {
    const rows = [2019, 2020, 2021, 2022, 2023, 2024].map((y, i) => ({
      fiscalYear: y,
      eps: 1 * Math.pow(1.1, i),
    }));
    expect(historicalEpsGrowth(rows)).toBeCloseTo(0.1, 6);
    expect(
      historicalEpsGrowth([
        { fiscalYear: 2020, eps: -1 },
        { fiscalYear: 2024, eps: 2 },
      ]),
    ).toBeNull();
    expect(historicalEpsGrowth([{ fiscalYear: 2024, eps: 2 }])).toBeNull();
    expect(
      historicalEpsGrowth([
        { fiscalYear: 2024, eps: 1 },
        { fiscalYear: 2024, eps: 2 },
      ]),
    ).toBeNull();
  });

  it('closeOnOrBefore finds the last close within the tolerance window', () => {
    const prices = [
      { date: '2024-12-30', close: 10 },
      { date: '2025-01-31', close: 11 },
    ];
    expect(closeOnOrBefore(prices, '2024-12-31')).toBe(10);
    expect(closeOnOrBefore(prices, '2025-06-30')).toBeNull(); // last close too far back
    expect(closeOnOrBefore(prices, '2020-12-31')).toBeNull();
    expect(closeOnOrBefore(prices, null)).toBeNull();
    expect(closeOnOrBefore(prices, 'not a date')).toBeNull();
  });
});

describe('normalize', () => {
  it('maps TTM, balance and derived per-share values', () => {
    const s = normalize(input());
    expect(s.price).toBe(100);
    expect(s.sharesOutstanding).toBe(20);
    expect(s.marketCap).toBe(2000);
    expect(s.ttm).toMatchObject({
      revenue: 1000,
      ebitda: 200,
      ebit: 150,
      eps: 5,
      operatingCashFlow: 180,
      capex: -30,
    });
    expect(s.ttm.taxRate).toBeCloseTo(0.2);
    expect(s.ttm.interestExpense).toBeNull();
    expect(s.balance).toEqual({
      totalDebt: 300,
      cashAndEquivalents: 50,
      totalEquity: 400,
      bookValuePerShare: 20,
    });
    expect(s.dataWarnings).toEqual([]);
  });

  it('turns missing fields into null, never 0', () => {
    const s = normalize(input({ ttmIncome: [], ttmCashFlow: [], quarterBalance: [] }));
    expect(s.ttm.revenue).toBeNull();
    expect(s.ttm.capex).toBeNull();
    expect(s.balance.totalEquity).toBeNull();
    expect(s.balance.bookValuePerShare).toBeNull();
    expect(s.sharesOutstanding).toBeNull();
    expect(s.marketCap).toBeNull();
    expect(s.dataWarnings).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/Shares outstanding/),
        expect.stringMatching(/trailing-twelve-month/),
      ]),
    );
  });

  it('flags an invalid price', () => {
    const s = normalize(input({ quote: { ticker: 'X', price: null } }));
    expect(s.price).toBeNull();
    expect(s.dataWarnings).toContain('No valid share price.');
  });

  it('flags stale reports', () => {
    const s = normalize(input({ now: new Date('2028-06-01') }));
    expect(s.dataWarnings.some((w) => w.includes('may be stale'))).toBe(true);
  });

  it('notes currency conversion when reports use another currency', () => {
    const s = normalize(input({ profile: { ...input().profile, reportCurrency: 'EUR' } }));
    expect(s.dataWarnings).toContain('Reports are published in EUR, converted to SEK.');
  });

  it('falls back to the annual balance sheet and last annual dividend', () => {
    const s = normalize(
      input({
        quarterBalance: [],
        ttmIncome: [{ ...input().ttmIncome[0], dividendsPerShare: null }],
        annualIncome: [
          {
            period: 'annual',
            fiscalYear: 2025,
            fiscalQuarter: null,
            endDate: '2025-12-31',
            eps: 4,
            dividendsPerShare: 1.5,
          },
        ],
        annualBalance: [
          {
            period: 'annual',
            fiscalYear: 2025,
            fiscalQuarter: null,
            endDate: '2025-12-31',
            totalEquity: 380,
            sharesOutstanding: 19,
          },
        ],
      }),
    );
    expect(s.balance.totalEquity).toBe(380);
    expect(s.ttm.dividendsPerShare).toBe(1.5);
  });

  it('keeps provider estimates when present', () => {
    const s = normalize(input({ estimates: { forwardEps: 6, epsGrowthRate: 0.08, source: 'analyst' } }));
    expect(s.estimates).toEqual({ forwardEps: 6, epsGrowthRate: 0.08, source: 'analyst' });
  });

  it('reports source "none" when no growth can be derived', () => {
    expect(normalize(input()).estimates).toEqual({ forwardEps: null, epsGrowthRate: null, source: 'none' });
  });
});

describe('loadSnapshot (MockProvider fixtures)', () => {
  it('profitable large-cap: complete snapshot with 10 years of history', async () => {
    const s = await loadSnapshot(provider, 'NVRK B', { now: NOW });
    expect(s.name).toBe('Nordverk Industri AB');
    expect(s.marketCap).toBeCloseTo(s.price * s.sharesOutstanding, 0);
    expect(s.ttm.eps).toBeGreaterThan(0);
    expect(s.price / s.ttm.eps).toBeCloseTo(31, 0);
    expect(s.history).toHaveLength(10);
    expect(s.history[0].fiscalYear).toBe(2016);
    expect(s.history.every((h) => h.price !== null)).toBe(true);
    expect(s.estimates.source).toBe('historical');
    expect(s.estimates.epsGrowthRate).toBeGreaterThan(0);
    expect(s.dataWarnings).toEqual([]);
  });

  it('bank: high leverage is preserved, sector is Financials', async () => {
    const s = await loadSnapshot(provider, 'FJBK A', { now: NOW });
    expect(s.sector).toBe('Financials');
    expect(s.balance.totalDebt / s.balance.totalEquity).toBeCloseTo(8, 1);
  });

  it('loss-making company: negative EPS and no historical growth', async () => {
    const s = await loadSnapshot(provider, 'MOLN', { now: NOW });
    expect(s.ttm.eps).toBeLessThan(0);
    expect(s.estimates).toMatchObject({ epsGrowthRate: null, source: 'none' });
  });

  it('cyclical at peak: TTM EPS above every historical year', async () => {
    const s = await loadSnapshot(provider, 'STAL B', { now: NOW });
    expect(s.ttm.eps).toBeGreaterThan(Math.max(...s.history.map((h) => h.eps)));
  });

  it('EUR reporter carries a conversion note', async () => {
    const s = await loadSnapshot(provider, 'JERN B', { now: NOW });
    expect(s.reportCurrency).toBe('EUR');
    expect(s.dataWarnings.some((w) => w.includes('EUR'))).toBe(true);
  });

  it('partial failures still produce a snapshot with a warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const flaky = new MockProvider();
    flaky.getPriceHistory = async () => {
      throw new Error('boom');
    };
    flaky.getEstimates = async () => {
      throw new Error('boom');
    };
    const s = await loadSnapshot(flaky, 'NVRK B', { now: NOW });
    expect(s.price).toBeGreaterThan(0);
    expect(s.history.every((h) => h.price === null)).toBe(true);
    expect(s.dataWarnings).toContain('Could not load: estimates, price history.');
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('propagates an unknown ticker', async () => {
    await expect(loadSnapshot(provider, 'NOPE')).rejects.toThrow(/Unknown ticker/);
  });
});
