import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createAnalysisService, median } from '@tf/core';
import { MockProvider } from '../src/index.js';

const domain = JSON.parse(readFileSync(new URL('../../../config/domain.json', import.meta.url), 'utf8'));
const thresholds = JSON.parse(
  readFileSync(new URL('../../../config/thresholds.json', import.meta.url), 'utf8'),
);
const DERIVE = { includeLeasesInDebt: true, fallbackTaxRate: 0.206, maxTaxRate: 0.5 };
const clock = () => new Date('2026-12-13T10:00:00Z');

const service = (provider = new MockProvider({ deriveOptions: DERIVE })) =>
  createAnalysisService({ provider, domain, thresholds, clock });
const svc = service();
const byId = (analysis) => Object.fromEntries(analysis.metrics.map((m) => [m.id, m]));

describe('AnalysisService.analyze on real watchlist data', () => {
  it('Volvo B: header, ≥ 12 metrics, signals with basis, summary', async () => {
    const a = await svc.analyze('volv-b');
    expect(a.instrument).toMatchObject({ ticker: 'VOLV B', name: 'AB Volvo', currency: 'SEK', price: 341.1 });
    expect(a.instrument.dataNote).toMatch(/ESEF annual reports/);
    expect(a.profile.id).toBe('default');
    expect(a.metrics.length).toBeGreaterThanOrEqual(12);
    const m = byId(a);
    // P/E 341.1 / 16.94 vs real FY2022–25 P/Es (11.14, 8.93, 11.02, 16.60)
    expect(m.pe.value).toBeCloseTo(341.1 / 16.94, 6);
    const hist = [179.32 / 16.09, 218.7 / 24.5, 273.02 / 24.78, 281.13 / 16.94];
    expect(m.pe.comparison.vsMedian).toBeCloseTo(341.1 / 16.94 / median(hist) - 1, 6);
    expect(m.pe).toMatchObject({ signal: 'expensive', basis: 'history', primary: true });
    expect(m.pe.explanation).toMatch(/^Expensive vs 4y median \(\+82%\)$/);
    expect(m.ev_ebitda).toMatchObject({
      value: null,
      status: 'na',
      warnings: ['missing EBITDA'],
      signal: 'n/a',
    });
    expect(m.roe.signal).toBeNull();
    expect(a.summary.cheap + a.summary.fair + a.summary.expensive + a.summary.na).toBe(
      a.summary.counted.length,
    );
    expect(a.flags).toEqual([]);
    expect(a.warnings).toEqual(expect.arrayContaining([expect.stringMatching(/Financial Services/)]));
    expect(a.generatedAt).toBe('2026-12-13T10:00:00.000Z');
  });

  it('no metric ever returns NaN, Infinity or a negative multiple', async () => {
    for (const id of await new MockProvider({ deriveOptions: DERIVE }).listInstruments()) {
      for (const m of (await svc.analyze(id)).metrics) {
        if (m.value !== null) expect(Number.isFinite(m.value)).toBe(true);
        if (m.format === 'multiple' && m.value !== null) expect(m.value).toBeGreaterThanOrEqual(0);
        if (m.status === 'na') expect(m.warnings[0]).toBeTruthy();
      }
    }
  });

  it('every signal states its basis', async () => {
    for (const id of ['volv-b', 'eric-b', 'saab-b', 'nvrk-b', 'fjbk-a']) {
      for (const m of (await svc.analyze(id)).metrics) {
        if (m.signal && m.signal !== 'n/a') {
          expect(['peers', 'history', 'sector_bands', 'default_bands']).toContain(m.basis);
          expect(m.explanation).toMatch(/vs (peers|\d+y median|sector bands|default bands)/);
        }
      }
    }
  });
});

describe('AnalysisService.analyze on archetypes', () => {
  it('peer group uses the peers basis', async () => {
    const m = byId(await svc.analyze('nvrk-b'));
    expect(m.pe.basis).toBe('peers');
    expect(m.pe.explanation).toMatch(/vs peers \(\d+(st|nd|rd|th) percentile\)/);
  });

  it('bank: EV metrics hidden, no leverage flag despite D/E 8, falling-EPS flag', async () => {
    const a = await svc.analyze('fjbk-a');
    expect(a.profile.id).toBe('bank');
    expect(a.profile.caveat.text).toMatch(/Bank/);
    const ids = a.metrics.map((m) => m.id);
    expect(ids).not.toContain('ev_ebit');
    expect(ids).not.toContain('p_fcf');
    expect(byId(a).debt_equity.value).toBeGreaterThan(2);
    expect(byId(a).pe.signal).toBe('cheap');
    expect(a.flags.map((f) => f.id)).toEqual(['falling-eps']);
    expect(a.summary.counted).toEqual(['pb', 'pe', 'dividend_yield']);
  });

  it('cyclical at peak → peak-cycle flag', async () => {
    const a = await svc.analyze('stal-b');
    expect(a.flags.map((f) => f.id)).toContain('peak-cycle');
  });

  it('investment company: P/E less meaningful, summary counts only primary metrics', async () => {
    const a = await svc.analyze('invh-b');
    const m = byId(a);
    expect(m.pe.lessMeaningful).toBe(true);
    expect(m.nav_discount.value).toBeCloseTo(0.22, 2);
    expect(a.summary.counted).toEqual(['p_nav', 'nav_discount', 'dividend_yield']);
  });

  it('real estate: NAV and earnings from property management', async () => {
    const m = byId(await svc.analyze('stad-b'));
    expect(m.p_pme.primary).toBe(true);
    expect(m.p_nav.value).toBeCloseTo(0.7, 2);
    expect(m.pe.lessMeaningful).toBe(true);
  });

  it('loss-maker: N/A with reasons, no dividend shown as — without a signal', async () => {
    const a = await svc.analyze('moln');
    const m = byId(a);
    expect(m.pe).toMatchObject({ value: null, warnings: ['negative earnings'], signal: 'n/a' });
    expect(m.dividend_yield).toMatchObject({ status: 'none', signal: null });
    expect(a.summary.counted).not.toContain('dividend_yield');
  });

  it('EUR reporter keeps its currency', async () => {
    expect((await svc.analyze('nskg')).instrument.currency).toBe('EUR');
  });

  it('filters: metricIds, categories and brief detail', async () => {
    expect((await svc.analyze('volv-b', { metricIds: ['pe', 'pb'] })).metrics.map((m) => m.id)).toEqual([
      'pe',
      'pb',
    ]);
    expect(
      (await svc.analyze('volv-b', { categories: ['quality'] })).metrics.every(
        (m) => m.category === 'quality',
      ),
    ).toBe(true);
    const brief = await svc.analyze('fjbk-a', { detail: 'brief' });
    expect(brief.metrics.map((m) => m.id)).toEqual(['pe', 'pb', 'dividend_yield', 'roe']);
  });

  it('a failing peer is dropped with a warning; failing history degrades to bands', async () => {
    const provider = new MockProvider({ deriveOptions: DERIVE });
    const original = provider.getSnapshot.bind(provider);
    provider.getSnapshot = (id) => (id === 'mask-a' ? Promise.reject(new Error('down')) : original(id));
    provider.getHistory = () => Promise.reject(new Error('db offline'));
    const a = await service(provider).analyze('nvrk-b');
    expect(a.peers).toEqual({ count: 2, instrumentIds: ['tryk-b', 'verk'] });
    expect(a.warnings).toEqual(
      expect.arrayContaining([
        'Peer mask-a could not be loaded and was left out.',
        'History unavailable: db offline',
      ]),
    );
    expect(byId(a).pe.basis).toBe('default_bands');
  });

  it('failing peer list → warning, analysis still succeeds', async () => {
    const provider = new MockProvider({ deriveOptions: DERIVE });
    provider.getPeers = () => Promise.reject(new Error('no peers'));
    const a = await service(provider).analyze('nvrk-b');
    expect(a.warnings).toContain('Peers unavailable: no peers');
  });
});

describe('comparePeers, metricHistory, valuate', () => {
  it('peer table with medians, percentiles and missing peers', async () => {
    const r = await svc.comparePeers('nvrk-b', {
      peers: ['mask-a', 'tryk-b', 'verk', 'nope'],
      metricIds: ['pe', 'pb', 'roe'],
    });
    expect(r.rows.map((x) => x.ticker)).toEqual(['NVRK B', 'MASK A', 'TRYK B', 'VERK']);
    expect(r.rows[0].isSelected).toBe(true);
    expect(r.missingPeers).toEqual(['nope']);
    expect(r.medians.pe).toBeCloseTo(median(r.rows.slice(1).map((x) => x.values.pe)));
    expect(r.percentiles.pe).toBeGreaterThan(50);
    const defaults = await svc.comparePeers('nvrk-b');
    expect(defaults.metricIds).toContain('ev_ebit');
    expect((await svc.comparePeers('moln', { metricIds: ['pe'] })).percentiles.pe).toBeNull();
  });

  it('metric history: points, median, ±1σ inputs, current vs median', async () => {
    const h = await svc.metricHistory('volv-b', 'pe');
    expect(h.points.map((p) => p.fiscalYear)).toEqual([2022, 2023, 2024, 2025]);
    expect(h.points[0].value).toBeCloseTo(179.32 / 16.09, 6);
    expect(h.median).toBeCloseTo(median(h.points.map((p) => p.value)), 10);
    expect(h.stdDev).toBeGreaterThan(0);
    expect(h.current).toBeCloseTo(341.1 / 16.94, 6);
    expect(h.vsMedian).toBeCloseTo(h.current / h.median - 1, 10);
    const loss = await svc.metricHistory('moln', 'pe');
    expect(loss.points.every((p) => p.value === null && p.status === 'na')).toBe(true);
    expect(loss.median).toBeNull();
    expect(loss.vsMedian).toBeNull();
    await expect(svc.metricHistory('volv-b', 'forward_pe')).rejects.toThrow(/disabled/);
  });

  it('valuation models with params, defaults from history and sensitivity', async () => {
    const dcf = await svc.valuate('eric-b', 'dcf');
    expect(dcf.model.id).toBe('dcf');
    expect(dcf.params.map((p) => p.id)).toEqual(['n', 'growth', 'r', 'g']);
    expect(dcf.params[1].default).toBeCloseTo(Math.pow(236681 / 271546, 1 / 3) - 1, 4); // Ericsson revenue CAGR FY2022–25
    expect(dcf.sensitivity[1][1]).toBeCloseTo(dcf.intrinsicValuePerShare, 8);
    const raised = await svc.valuate('eric-b', 'dcf', { r: 0.11 });
    expect(raised.intrinsicValuePerShare).toBeLessThan(dcf.intrinsicValuePerShare);
    const ddm = await svc.valuate('saab-b', 'ddm', { r: 0.08, g: 0.03 });
    expect(ddm.intrinsicValuePerShare).toBeCloseTo((2.4 * 1.03) / 0.05, 8);
    expect((await svc.valuate('moln', 'graham')).intrinsicValuePerShare).toBeNull();
    await expect(svc.valuate('volv-b', 'nope')).rejects.toThrow(/Unknown valuation model/);
  });
});

describe('screen, search, resolve, describe, provenance', () => {
  it('screens a universe; partial failures are reported, not thrown', async () => {
    const r = await svc.screen({ sector: 'industrials' }, [{ metricId: 'pe', op: '<', value: 22 }]);
    expect(r.matches.map((m) => m.ticker)).toEqual(['VOLV B', 'VOLV A', 'MASK A', 'VERK']);
    expect(r.rejected.find((x) => x.ticker === 'SAAB B').failed[0]).toMatchObject({
      metricId: 'pe',
      op: '<',
    });
    const ids = await svc.screen(['volv-b', 'nope'], [{ metricId: 'pb', op: 'between', value: [1, 5] }]);
    expect(ids.matches.map((m) => m.instrumentId)).toEqual(['volv-b']);
    expect(ids.errors).toEqual([{ instrumentId: 'nope', message: 'Unknown instrument "nope".' }]);
    const any = await svc.screen(
      ['moln'],
      [
        { metricId: 'pe', op: '<=', value: 10 },
        { metricId: 'ps', op: '>=', value: 1 },
      ],
      { match: 'any' },
    );
    expect(any.matches).toHaveLength(1);
    const gt = await svc.screen(['saab-b'], [{ metricId: 'pe', op: '>', value: 50 }]);
    expect(gt.matches).toHaveLength(1);
  });

  it('rejects bad conditions with actionable messages', async () => {
    await expect(svc.screen(['volv-b'], [{ metricId: 'pe', op: '!=', value: 1 }])).rejects.toThrow(
      /Unknown operator/,
    );
    await expect(svc.screen(['volv-b'], [{ metricId: 'pe', op: 'between', value: 3 }])).rejects.toThrow(
      /between/,
    );
    await expect(svc.screen(['volv-b'], [{ metricId: 'peg', op: '<', value: 1 }])).rejects.toThrow(
      /disabled/,
    );
    await expect(svc.screen(['volv-b'], [{ metricId: 'xyz', op: '<', value: 1 }])).rejects.toThrow(
      /Unknown metric/,
    );
  });

  it('search, resolve, describeMetric, provenance', async () => {
    expect((await svc.search('saab')).map((s) => s.ticker)).toEqual(['SAAB B']);
    expect((await svc.resolve('volvo')).candidates.map((c) => c.ticker)).toEqual(['VOLV A', 'VOLV B']);
    expect((await svc.resolve('volv-b')).match.instrumentId).toBe('volv-b');
    expect(svc.describeMetric('nav_discount').label).toBe('Discount to NAV (substansrabatt)');
    const [p] = await svc.provenance('eric-b', 'eps_basic', 'FY2025');
    expect(p).toMatchObject({ value: 8.53, source: { elements: ['ifrs-full:BasicEarningsLossPerShare'] } });
  });
});
