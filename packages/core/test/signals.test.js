import { describe, it, expect } from 'vitest';
import {
  SignalEngine,
  ordinal,
  valueTrapFlags,
  createDefaultMetricRegistry,
  createDefaultProfileRegistry,
  SectorProfile,
  ProfileRegistry,
  NotImplementedError,
} from '../src/index.js';
import { DOMAIN, THRESHOLDS, makeSnapshot } from './helpers.js';

const registry = createDefaultMetricRegistry();
const pe = registry.require('pe');
const fcfYield = registry.require('fcf_yield');
const engine = new SignalEngine({ config: DOMAIN.signals, thresholds: THRESHOLDS });
const industrials = { sectorId: 'industrials', branchId: 'machinery', profileId: null };

describe('SignalEngine', () => {
  it('≥3 peers: 10th percentile, lowerIsCheaper → cheap, basis peers', () => {
    // value 10 is lowest of [10, 20, 30, ... 100] → percentile 0; use 11 peers so 10 sits low
    const peers = [12, 14, 16, 18, 20, 22, 24, 26, 28, 30];
    const s = engine.evaluate(pe, 13, { peerValues: peers });
    expect(s).toMatchObject({ signal: 'cheap', basis: 'peers' });
    expect(s.peerPercentile).toBeCloseTo(10);
    expect(s.explanation).toBe('Cheap vs peers (10th percentile)');
  });

  it('same percentile, higherIsCheaper → expensive', () => {
    const peers = [0.012, 0.014, 0.016, 0.018, 0.02, 0.022, 0.024, 0.026, 0.028, 0.03];
    expect(engine.evaluate(fcfYield, 0.013, { peerValues: peers })).toMatchObject({
      signal: 'expensive',
      basis: 'peers',
    });
  });

  it('top 30% of peers → expensive; middle → fair', () => {
    expect(engine.evaluate(pe, 40, { peerValues: [10, 12, 14] }).signal).toBe('expensive');
    expect(engine.evaluate(pe, 13, { peerValues: [10, 12, 14, 16] }).signal).toBe('fair');
  });

  it('<3 peers but 5y history: 25% below the median → cheap, basis history', () => {
    const s = engine.evaluate(pe, 15, { peerValues: [10, 30], historyValues: [20, 19, 21, 20, 20] });
    expect(s).toMatchObject({ signal: 'cheap', basis: 'history', explanation: 'Cheap vs 5y median (−25%)' });
    expect(s.vsMedian).toBeCloseTo(-0.25);
  });

  it('history above the band → expensive; within → fair; flipped for yields', () => {
    expect(engine.evaluate(pe, 30, { historyValues: [20, 20, 20] }).explanation).toBe(
      'Expensive vs 3y median (+50%)',
    );
    expect(engine.evaluate(pe, 21, { historyValues: [20, 20, 20] }).signal).toBe('fair');
    expect(engine.evaluate(fcfYield, 0.08, { historyValues: [0.05, 0.05, 0.05] }).signal).toBe('cheap');
    expect(engine.evaluate(fcfYield, 0.02, { historyValues: [0.05, 0.05, 0.05] }).signal).toBe('expensive');
  });

  it('only the most recent historyYears values count', () => {
    const s = engine.evaluate(pe, 20, { historyValues: [100, 100, 100, 20, 20, 20, 20, 20] });
    expect(s.basis).toBe('history');
    expect(s.signal).toBe('fair');
  });

  it('history with a non-positive median is skipped', () => {
    expect(engine.evaluate(fcfYield, 0.03, { historyValues: [-0.1, -0.2, 0.01] }).basis).toBe(
      'default_bands',
    );
  });

  it('neither available → sector bands, else default bands', () => {
    const bank = { sectorId: 'financials', branchId: 'banks', profileId: null };
    expect(engine.evaluate(pe, 12, { sector: bank })).toMatchObject({
      signal: 'fair',
      basis: 'sector_bands',
      explanation: 'Fair vs sector bands',
    });
    expect(engine.evaluate(pe, 12, { sector: industrials })).toMatchObject({
      signal: 'cheap',
      basis: 'default_bands',
    });
    expect(engine.evaluate(pe, 30, {})).toMatchObject({ signal: 'expensive', basis: 'default_bands' });
    expect(engine.evaluate(fcfYield, 0.06, {}).signal).toBe('cheap');
    expect(engine.evaluate(fcfYield, 0.01, {}).signal).toBe('expensive');
  });

  it('calibrated sector percentiles win over configured bands', () => {
    const calibrated = new SignalEngine({
      config: DOMAIN.signals,
      thresholds: THRESHOLDS,
      calibratedBands: { industrials: { pe: { p30: 18, p70: 26 }, fcf_yield: { p30: 0.02, p70: 0.04 } } },
    });
    expect(calibrated.evaluate(pe, 17, { sector: industrials })).toMatchObject({
      signal: 'cheap',
      basis: 'sector_bands',
    });
    expect(calibrated.evaluate(fcfYield, 0.05, { sector: industrials }).signal).toBe('cheap');
  });

  it('null metric value → n/a; no band → n/a; non-valuation metric → null', () => {
    expect(engine.evaluate(pe, null, {})).toMatchObject({ signal: 'n/a', basis: null });
    const noBands = new SignalEngine({ config: DOMAIN.signals, thresholds: { default: {} } });
    expect(noBands.evaluate(pe, 10, {})).toMatchObject({ signal: 'n/a', explanation: 'No comparison basis' });
    expect(engine.evaluate(registry.require('roe'), 0.2, {})).toBeNull();
  });

  it.each([
    [1, '1st'],
    [2, '2nd'],
    [3, '3rd'],
    [4, '4th'],
    [11, '11th'],
    [12, '12th'],
    [13, '13th'],
    [21, '21st'],
    [18, '18th'],
  ])('ordinal(%i) = %s', (n, s) => {
    expect(ordinal(n)).toBe(s);
  });
});

describe('value-trap flags (spec §4.7)', () => {
  const cheap = { signal: 'cheap' };
  const metrics = (over = {}) => ({
    pe: { value: 8, signal: cheap },
    roe: { value: 0.15 },
    debt_equity: { value: 0.5 },
    ...over,
  });
  const run = (snapshot, m, peHistory = []) =>
    valueTrapFlags({ snapshot, metrics: m, peHistory, config: DOMAIN.valueTraps });

  it('low P/E + ROE 5% → flag low-roe', () => {
    expect(run(makeSnapshot(), metrics({ roe: { value: 0.05 } })).map((f) => f.id)).toEqual(['low-roe']);
  });

  it('low P/E + Debt/Equity 3 → leverage flag; banks and investment companies exempt', () => {
    expect(run(makeSnapshot(), metrics({ debt_equity: { value: 3 } })).map((f) => f.id)).toEqual([
      'leverage',
    ]);
    const bank = makeSnapshot({ sector: { sectorId: 'financials', branchId: 'banks', profileId: null } });
    expect(run(bank, metrics({ debt_equity: { value: 8 } }))).toEqual([]);
    const investco = makeSnapshot({
      sector: { sectorId: 'other', branchId: 'investment_companies', profileId: null },
    });
    expect(run(investco, metrics({ debt_equity: { value: 8 } }))).toEqual([]);
  });

  it('low P/E + EPS falling year over year (R12 vs a year ago, else last two FYs)', () => {
    const falling = makeSnapshot({ r12YearAgo: { eps_basic: 7 } });
    expect(run(falling, metrics()).map((f) => f.id)).toEqual(['falling-eps']);
    const rising = makeSnapshot({ r12YearAgo: { eps_basic: 4 } });
    expect(run(rising, metrics())).toEqual([]);
    const viaHistory = valueTrapFlags({
      snapshot: makeSnapshot(),
      metrics: metrics(),
      peHistory: [],
      epsHistory: [
        { fiscalYear: 2024, eps: 6 },
        { fiscalYear: 2025, eps: 5 },
      ],
      config: DOMAIN.valueTraps,
    });
    expect(viaHistory.map((f) => f.id)).toEqual(['falling-eps']);
  });

  it('no low P/E → no low-P/E flags', () => {
    expect(
      run(
        makeSnapshot(),
        metrics({ pe: { value: 30, signal: { signal: 'expensive' } }, roe: { value: 0.01 } }),
      ),
    ).toEqual([]);
  });

  it('cyclical at peak: P/E in the bottom 20% of its own history → peak-cycle', () => {
    const steel = makeSnapshot({ sector: { sectorId: 'materials', branchId: 'steel', profileId: null } });
    const flags = run(steel, metrics({ pe: { value: 4, signal: { signal: 'fair' } } }), [12, 18, 10, 5]);
    expect(flags).toEqual([
      { id: 'peak-cycle', message: 'P/E may be depressed by peak-cycle earnings', metricIds: ['pe'] },
    ]);
    expect(run(steel, metrics({ pe: { value: 15, signal: null } }), [12, 18, 10, 5])).toEqual([]);
    expect(
      run(
        makeSnapshot({ sector: { sectorId: 'technology', branchId: 'software' } }),
        metrics({ pe: { value: 4 } }),
        [12, 18, 10],
      ),
    ).toEqual([]);
  });
});

describe('sector profiles (spec §4.6)', () => {
  const profiles = createDefaultProfileRegistry();

  it('resolves in order: investment company, real estate, bank, default', () => {
    expect(profiles.ids()).toEqual(['investment_company', 'real_estate', 'bank', 'default']);
    expect(profiles.resolve({ sectorId: 'financials', branchId: 'investment_companies' }).id).toBe(
      'investment_company',
    );
    expect(profiles.resolve({ sectorId: 'real_estate', branchId: 'residential' }).id).toBe('real_estate');
    expect(profiles.resolve({ sectorId: 'financials', branchId: 'banks' }).id).toBe('bank');
    expect(profiles.resolve({ sectorId: 'industrials', branchId: 'machinery' }).id).toBe('default');
  });

  it('investment company: P/E "less meaningful", NAV metrics primary', () => {
    const p = profiles.require('investment_company');
    expect(p.primaryMetrics()).toEqual(['p_nav', 'nav_discount', 'dividend_yield']);
    expect(p.lessMeaningfulMetrics()).toContain('pe');
    expect(p.caveat().key).toBe('profile.investment_company.caveat');
  });

  it('bank: EV, net debt and FCF metrics hidden', () => {
    const p = profiles.require('bank');
    expect(p.hiddenMetrics()).toEqual(
      expect.arrayContaining(['ev_ebitda', 'ev_ebit', 'ev_sales', 'net_debt_equity', 'p_fcf', 'fcf_yield']),
    );
    expect(p.primaryMetrics()).toEqual(['pb', 'pe', 'roe', 'dividend_yield']);
  });

  it('real estate and default', () => {
    expect(profiles.require('real_estate').primaryMetrics()).toContain('p_pme');
    expect(profiles.require('real_estate').lessMeaningfulMetrics()).toEqual(['pe', 'earnings_yield']);
    const d = profiles.require('default');
    expect(d.primaryMetrics(registry)).toEqual([
      'pe',
      'earnings_yield',
      'ev_ebitda',
      'ev_ebit',
      'ev_sales',
      'ps',
      'pb',
      'p_fcf',
      'fcf_yield',
      'dividend_yield',
    ]);
    expect(d.hiddenMetrics()).toEqual(['p_nav', 'nav_discount', 'p_pme']);
    expect(d.caveat()).toBeNull();
    expect(d.lessMeaningfulMetrics()).toEqual([]);
  });

  it('abstract base and an empty registry', () => {
    expect(() => new SectorProfile()).toThrow(TypeError);
    class Bare extends SectorProfile {}
    expect(() => new Bare().matches({})).toThrow(NotImplementedError);
    expect(() => new Bare().primaryMetrics()).toThrow(NotImplementedError);
    expect(() => new ProfileRegistry().resolve({ sectorId: 'x' })).toThrow(/register DefaultProfile last/);
  });
});
