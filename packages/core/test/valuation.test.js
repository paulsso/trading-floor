import { describe, it, expect } from 'vitest';
import {
  ValuationModel,
  DcfModel,
  DividendDiscountModel,
  GrahamNumber,
  createDefaultModelRegistry,
  dcfPerShare,
  marginOfSafety,
  NotImplementedError,
  fact,
} from '../src/index.js';
import { DOMAIN, makeSnapshot } from './helpers.js';

const dcf = new DcfModel(DOMAIN.valuation.dcf);
const ddm = new DividendDiscountModel(DOMAIN.valuation.ddm);
const graham = new GrahamNumber();

/** Annual points with the given revenues, oldest first. */
const history = (revenues, from = 2021) =>
  revenues.map((rev, i) => ({
    fiscalYear: from + i,
    periodEnd: `${from + i}-12-31`,
    avgPrice: null,
    facts: { revenue: fact(rev) },
    derived: {},
  }));

describe('ValuationModel (abstract)', () => {
  it('cannot be instantiated; missing overrides throw', () => {
    expect(() => new ValuationModel()).toThrow(TypeError);
    class Bare extends ValuationModel {}
    expect(() => new Bare().params()).toThrow(NotImplementedError);
    expect(() => new Bare().value()).toThrow(NotImplementedError);
  });

  it('resolveParams applies defaults, clamps and rejects unknown keys', () => {
    const specs = ddm.params();
    expect(ddm.resolveParams(specs, {})).toEqual({ values: { r: 0.08, g: 0.025 }, warnings: [] });
    expect(ddm.resolveParams(specs, { r: 0.5 })).toEqual({
      values: { r: 0.14, g: 0.025 },
      warnings: ['Discount rate clamped to 0.14'],
    });
    expect(() => ddm.resolveParams(specs, { x: 1 })).toThrow(/Unknown parameter\(s\) for ddm: x/);
    expect(() => ddm.resolveParams(specs, { r: 'high' })).toThrow(/must be a number/);
  });

  it('marginOfSafety', () => {
    expect(marginOfSafety(100, 80)).toBeCloseTo(0.2);
    expect(marginOfSafety(null, 80)).toBeNull();
    expect(marginOfSafety(-5, 80)).toBeNull();
  });
});

describe('DcfModel', () => {
  it('hand-computed 3-year case matches to within 0.01', () => {
    // FCF0 100, growth 5%, r 10%, g 2%, net debt 200, 10 shares (worked by hand: 118.2464)
    const { perShare, breakdown } = dcfPerShare({
      fcf0: 100,
      netDebt: 200,
      shares: 10,
      n: 3,
      growth: 0.05,
      r: 0.1,
      g: 0.02,
    });
    expect(perShare).toBeCloseTo(118.2464, 2);
    expect(breakdown.cashFlows.map((x) => +x.toFixed(4))).toEqual([105, 110.25, 115.7625]);
    expect(breakdown.terminalValue).toBeCloseTo(1475.9719, 3);
  });

  it('values the test company and returns a 3×3 sensitivity grid whose centre equals the base', () => {
    const r = dcf.value(makeSnapshot(), { growth: 0.05 });
    expect(r.intrinsicValuePerShare).toBeGreaterThan(0);
    expect(r.sensitivity).toHaveLength(3);
    for (const row of r.sensitivity) expect(row).toHaveLength(3);
    expect(r.sensitivity[1][1]).toBeCloseTo(r.intrinsicValuePerShare, 10);
    expect(r.paramsUsed).toEqual({ n: 5, growth: 0.05, r: 0.09, g: 0.02 });
    expect(r.marginOfSafety).toBeCloseTo((r.intrinsicValuePerShare - 110) / r.intrinsicValuePerShare, 10);
  });

  it('raising r lowers intrinsic value (monotonic over a range)', () => {
    const values = [0.06, 0.07, 0.08, 0.09, 0.1, 0.11, 0.12, 0.13].map(
      (r) => dcf.value(makeSnapshot(), { r, growth: 0.04 }).intrinsicValuePerShare,
    );
    for (let i = 1; i < values.length; i++) expect(values[i]).toBeLessThan(values[i - 1]);
  });

  it('r ≤ g → null with a warning', () => {
    const r = dcf.value(makeSnapshot(), { r: 0.04, g: 0.04 });
    expect(r.intrinsicValuePerShare).toBeNull();
    expect(r.warnings).toContain('discount rate must exceed terminal growth');
  });

  it('FCF ≤ 0 → null', () => {
    const r = dcf.value(makeSnapshot({ flows: { cfo: 20 } }));
    expect(r).toMatchObject({
      intrinsicValuePerShare: null,
      warnings: expect.arrayContaining(['free cash flow must be positive']),
    });
  });

  it('missing net debt or shares → null', () => {
    const r = dcf.value(
      makeSnapshot({ instants: { borrowings_current: undefined, borrowings_noncurrent: undefined } }),
    );
    expect(r.warnings).toContain('missing net debt or shares outstanding');
  });

  it('net debt larger than the cash flows → null rather than a negative value', () => {
    const r = dcf.value(makeSnapshot({ instants: { borrowings_noncurrent: 100000 } }), { growth: 0 });
    expect(r.intrinsicValuePerShare).toBeNull();
    expect(r.warnings).toContain('net debt exceeds the discounted cash flows');
    expect(r.sensitivity.flat().every((v) => v === null)).toBe(true);
  });

  it('stage-1 growth defaults to the 5-year revenue CAGR, clamped to [−10%, +20%]', () => {
    expect(dcf.defaultGrowth(history([100, 110, 121]))).toEqual({
      growth: expect.closeTo(0.1, 10),
      fromHistory: true,
    });
    expect(dcf.defaultGrowth(history([100, 300])).growth).toBe(0.2);
    expect(dcf.defaultGrowth(history([100, 10])).growth).toBe(-0.1);
    expect(dcf.defaultGrowth([])).toEqual({ growth: 0.02, fromHistory: false });
    expect(dcf.defaultGrowth(history([-5, 100]))).toEqual({ growth: 0.02, fromHistory: false });
    const growthSpec = dcf
      .params(undefined, { history: history([100, 110, 121]) })
      .find((p) => p.id === 'growth');
    expect(growthSpec.default).toBe(0.1);
  });

  it('warns when growth falls back for lack of history', () => {
    expect(dcf.value(makeSnapshot()).warnings[0]).toMatch(/No revenue history/);
    expect(dcf.value(makeSnapshot(), {}, { history: history([100, 105, 110]) }).warnings).toEqual([]);
  });

  it('sensitivity cells with r ≤ g are null', () => {
    const grid = dcf.sensitivityGrid({
      fcf0: 100,
      netDebt: 0,
      shares: 10,
      n: 5,
      growth: 0.03,
      r: 0.04,
      g: 0.035,
    });
    expect(grid[0][2]).toBeNull(); // r 3% vs g 4%
    expect(grid[2][0]).toBeGreaterThan(0);
  });
});

describe('DividendDiscountModel', () => {
  it('DPS 2, g 0.03, r 0.08 → 2·1.03 / 0.05 = 41.20', () => {
    const r = ddm.value(makeSnapshot(), { r: 0.08, g: 0.03 });
    expect(r.intrinsicValuePerShare).toBeCloseTo(41.2, 10);
    expect(r.breakdown).toEqual({ dps: 2, d1: 2.06 });
  });

  it('no dividend → null', () => {
    expect(ddm.value(makeSnapshot({ flows: { dps: 0 } })).warnings).toContain('no dividend');
  });

  it('r ≤ g → null', () => {
    expect(ddm.value(makeSnapshot(), { r: 0.05, g: 0.05 }).warnings).toContain(
      'discount rate must exceed dividend growth',
    );
  });
});

describe('GrahamNumber', () => {
  it('EPS 5, BVPS 20 → √(22.5·5·20) ≈ 47.43', () => {
    const s = makeSnapshot({ flows: { eps_basic: 5 }, instants: { equity_owners: 400 } });
    expect(graham.value(s).intrinsicValuePerShare).toBeCloseTo(47.43, 2);
    expect(graham.params()).toEqual([]);
  });

  it('negative EPS or BVPS → null', () => {
    expect(graham.value(makeSnapshot({ flows: { eps_basic: -1 } })).warnings).toContain(
      'EPS must be positive',
    );
    expect(graham.value(makeSnapshot({ instants: { equity_owners: -1 } })).warnings).toContain(
      'book value per share must be positive',
    );
  });
});

describe('model registry', () => {
  it('holds dcf, ddm and graham in order and rejects duplicates', () => {
    const models = createDefaultModelRegistry(DOMAIN.valuation);
    expect(models.ids()).toEqual(['dcf', 'ddm', 'graham']);
    expect(() => models.register(graham)).toThrow(/Duplicate/);
    expect(() => models.register({})).toThrow(TypeError);
  });
});
