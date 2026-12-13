import { describe, it, expect } from 'vitest';
import {
  Metric,
  RatioMetric,
  YieldMetric,
  MetricRegistry,
  createDefaultMetricRegistry,
  NotImplementedError,
  fact,
  MISSING,
} from '../src/index.js';
import { makeSnapshot } from './helpers.js';

const registry = createDefaultMetricRegistry();
const compute = (id, snapshot = makeSnapshot()) => registry.require(id).compute(snapshot);

class FixedRatio extends RatioMetric {
  id = 'fixed';
  inputNames = ['n', 'd'];
  inputLabels = ['top', 'earnings'];
  constructor(n, d, format = 'multiple') {
    super();
    this.n = n;
    this.d = d;
    this.format = format;
  }
  numerator() {
    return this.n;
  }
  denominator() {
    return this.d;
  }
}

describe('abstract bases', () => {
  it.each([Metric, RatioMetric, YieldMetric])('%o cannot be instantiated', (Base) => {
    expect(() => new Base()).toThrow(TypeError);
  });

  it('missing overrides throw NotImplementedError', () => {
    class Bare extends Metric {}
    class BareRatio extends RatioMetric {}
    expect(() => new Bare().compute()).toThrow(NotImplementedError);
    expect(() => new BareRatio().numerator()).toThrow(NotImplementedError);
    expect(() => new BareRatio().denominator()).toThrow(NotImplementedError);
  });
});

describe('RatioMetric', () => {
  it('100/4 → 25 with no warnings', () => {
    const r = new FixedRatio(fact(100), fact(4)).compute({});
    expect(r).toMatchObject({ value: 25, warnings: [], status: 'ok' });
    expect(r.inputs).toEqual({ n: fact(100), d: fact(4) });
  });

  it.each([
    [fact(0), 'earnings is zero'],
    [fact(-3), 'negative earnings'],
    [fact(NaN), 'missing earnings'],
    [MISSING, 'missing earnings'],
  ])('denominator %o → null with a reason naming the input', (d, reason) => {
    expect(new FixedRatio(fact(100), d).compute({})).toMatchObject({
      value: null,
      warnings: [reason],
      status: 'na',
    });
  });

  it('missing numerator → N/A', () => {
    expect(new FixedRatio(MISSING, fact(4)).compute({}).warnings).toEqual(['missing top']);
  });

  it('never returns a negative multiple', () => {
    expect(new FixedRatio(fact(-100), fact(4)).compute({})).toMatchObject({
      value: null,
      warnings: ['negative top'],
    });
  });

  it('negative ratios/percentages are allowed and flagged', () => {
    expect(new FixedRatio(fact(-1), fact(4), 'percent').compute({})).toMatchObject({
      value: -0.25,
      warnings: ['negative top'],
      status: 'ok',
    });
  });
});

describe('metric catalogue (hand calculations on the test company)', () => {
  // price 110, shares 20 → mcap 2200; net debt 250 → EV 2450; FCF 130; EBITDA 200; BVPS 24
  it.each([
    ['pe', 20],
    ['earnings_yield', 0.05],
    ['ev_ebitda', 12.25],
    ['ev_ebit', 2450 / 150],
    ['ev_sales', 2.45],
    ['ps', 2.2],
    ['pb', 110 / 24],
    ['p_fcf', 2200 / 130],
    ['fcf_yield', 130 / 2200],
    ['dividend_yield', 2 / 110],
    ['roe', 110 / 480],
    ['roic', (150 * (1 - 30 / 140)) / 750],
    ['debt_equity', 0.7],
    ['net_debt_equity', 0.5],
    ['net_debt_ebitda', 1.25],
    ['net_margin', 0.11],
  ])('%s', (id, expected) => {
    const r = compute(id);
    expect(r.status).toBe('ok');
    expect(r.value).toBeCloseTo(expected, 6);
  });

  it('inputs carry fact ids for provenance', () => {
    expect(compute('pe').inputs.eps_basic.factIds).toEqual(['e:eps_basic:FY2025']);
    expect(compute('pe').inputs.price.factIds).toEqual(['price:test-b:2026-12-11']);
    expect(compute('ev_ebit').inputs.enterprise_value.factIds).toContain('e:cash:FY2025');
  });

  it.each([
    ['pe', { flows: { eps_basic: -1 } }, 'negative earnings'],
    ['ev_ebitda', { flows: { depreciation_amortisation: undefined } }, 'missing EBITDA'],
    ['ev_ebit', { flows: { ebit: -5 } }, 'negative EBIT'],
    ['ps', { flows: { revenue: 0 } }, 'revenue is zero'],
    ['pb', { instants: { equity_owners: -10 } }, 'negative book value per share'],
    ['p_fcf', { flows: { cfo: 10 } }, 'negative free cash flow'],
    ['roe', { instants: { equity_owners: 0 } }, 'equity is zero'],
    ['debt_equity', { instants: { total_equity: -1 } }, 'negative equity'],
  ])('%s N/A case', (id, opts, reason) => {
    expect(compute(id, makeSnapshot(opts))).toMatchObject({ value: null, status: 'na', warnings: [reason] });
  });

  it('negative EV never shows as a multiple', () => {
    const s = makeSnapshot({ instants: { cash: 5000 } });
    expect(compute('ev_ebit', s)).toMatchObject({ value: null, warnings: ['negative enterprise value'] });
  });

  it('earnings yield allows losses but flags them', () => {
    expect(compute('earnings_yield', makeSnapshot({ flows: { eps_basic: -2.2 } }))).toMatchObject({
      value: -0.02,
      status: 'ok',
      warnings: ['negative earnings'],
    });
  });

  it('no dividend → "—" (status none), not N/A', () => {
    expect(compute('dividend_yield', makeSnapshot({ flows: { dps: 0 } }))).toMatchObject({
      value: null,
      status: 'none',
      warnings: [],
    });
    expect(compute('dividend_yield', makeSnapshot({ flows: { dps: undefined } })).status).toBe('none');
  });

  it('net debt metrics label net cash', () => {
    const s = makeSnapshot({ instants: { cash: 400 } });
    expect(compute('net_debt_equity', s)).toMatchObject({ value: -0.1, warnings: ['net cash'] });
    expect(compute('net_debt_ebitda', s)).toMatchObject({ value: -0.25, warnings: ['net cash'] });
  });

  it('NAV metrics', () => {
    const s = makeSnapshot({ instants: { nav_per_share: 137.5 } });
    expect(compute('p_nav', s).value).toBeCloseTo(0.8);
    expect(compute('nav_discount', s).value).toBeCloseTo(0.2);
    expect(compute('nav_discount', makeSnapshot({ instants: { nav_per_share: 100 } })).warnings).toEqual([
      'premium to NAV',
    ]);
    expect(compute('nav_discount')).toMatchObject({ value: null, warnings: ['no NAV per share'] });
    expect(compute('p_nav').warnings).toEqual(['missing NAV per share']);
    expect(
      compute('nav_discount', makeSnapshot({ price: null, instants: { nav_per_share: 100 } })).warnings,
    ).toEqual(['missing price']);
  });

  it('price ÷ earnings from property management per share', () => {
    const s = makeSnapshot({ flows: { property_mgmt_earnings: 100 } }); // 5 per share
    expect(compute('p_pme', s).value).toBeCloseTo(22);
    expect(compute('p_pme').warnings).toEqual(['missing earnings from property management']);
  });

  it('forward P/E and PEG exist but are disabled', () => {
    for (const id of ['forward_pe', 'peg']) {
      const m = registry.require(id);
      expect(m.enabled).toBe(false);
      expect(m.compute()).toMatchObject({ value: null, warnings: ['no estimates source configured'] });
    }
  });

  it('describe() exposes static metadata', () => {
    expect(registry.require('pe').describe()).toMatchObject({
      id: 'pe',
      formula: 'price ÷ R12 EPS',
      direction: 'lowerIsCheaper',
      naWhen: 'R12 EPS ≤ 0',
      enabled: true,
    });
    expect(registry.require('roe').isValuation).toBe(false);
  });
});

describe('MetricRegistry', () => {
  it('registering a duplicate id throws', () => {
    expect(() => registry.register(registry.require('pe'))).toThrow(/Duplicate metric id "pe"/);
  });

  it('accepts only Metric instances and ids', () => {
    expect(() => new MetricRegistry().register({ id: 'x' })).toThrow(TypeError);
  });

  it('list() order is deterministic and hides disabled metrics', () => {
    expect(registry.list().map((m) => m.id)).toMatchInlineSnapshot(`
      [
        "pe",
        "earnings_yield",
        "ev_ebitda",
        "ev_ebit",
        "ev_sales",
        "ps",
        "pb",
        "p_fcf",
        "fcf_yield",
        "dividend_yield",
        "roe",
        "roic",
        "debt_equity",
        "net_debt_equity",
        "net_debt_ebitda",
        "net_margin",
        "p_nav",
        "nav_discount",
        "p_pme",
      ]
    `);
    expect(registry.list({ includeDisabled: true })).toHaveLength(21);
  });

  it('byCategory returns exactly that category', () => {
    expect(registry.byCategory('earnings').map((m) => m.id)).toEqual(['pe', 'earnings_yield']);
    expect(registry.byCategory('enterprise').map((m) => m.id)).toEqual(['ev_ebitda', 'ev_ebit', 'ev_sales']);
  });

  it('computeAll returns one result per enabled metric and never throws', () => {
    const r = new MetricRegistry();
    class Boom extends Metric {
      id = 'boom';
      compute() {
        throw new Error('kaput');
      }
    }
    r.register(registry.require('pe')).register(new Boom());
    const all = r.computeAll(makeSnapshot());
    expect(Object.keys(all)).toEqual(['pe', 'boom']);
    expect(all.boom).toMatchObject({ value: null, status: 'na', warnings: ['calculation failed: kaput'] });
    expect(Object.keys(registry.computeAll(makeSnapshot()))).toHaveLength(19);
    expect(Object.keys(registry.computeAll(makeSnapshot(), ['pe', 'pb']))).toEqual(['pe', 'pb']);
  });

  it('get/require/has/ids', () => {
    expect(registry.has('pe')).toBe(true);
    expect(registry.get('nope')).toBeUndefined();
    expect(() => registry.require('nope')).toThrow(RangeError);
    expect(registry.ids()).toHaveLength(21);
  });
});
