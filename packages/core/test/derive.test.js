import { describe, it, expect } from 'vitest';
import { deriveConcepts, fact, derivedFact, valueOf, MISSING } from '../src/index.js';
import { facts, BASE_FLOWS, BASE_INSTANTS, DERIVE } from './helpers.js';

const derive = (flows = {}, instants = {}, opts = {}) =>
  deriveConcepts(
    { flows: facts({ ...BASE_FLOWS, ...flows }), instants: facts({ ...BASE_INSTANTS, ...instants }) },
    { ...DERIVE, ...opts },
  );

describe('fact values', () => {
  it('fact() keeps finite values only', () => {
    expect(fact(NaN).value).toBeNull();
    expect(fact(3, ['a'], 'xbrl', 0.99)).toEqual({
      value: 3,
      factIds: ['a'],
      method: 'xbrl',
      confidence: 0.99,
    });
  });

  it('derivedFact unions inputs and takes the weakest confidence', () => {
    const d = derivedFact(5, [fact(1, ['a'], 'xbrl', 0.99), fact(2, ['b', 'a'], 'extracted', 0.85)]);
    expect(d).toEqual({ value: 5, factIds: ['a', 'b'], method: 'derived', confidence: 0.85 });
    expect(derivedFact(1, []).confidence).toBe(1);
    expect(valueOf(MISSING)).toBeNull();
    expect(valueOf(undefined)).toBeNull();
  });
});

describe('deriveConcepts (spec §3.4)', () => {
  it('computes every derived concept with its derivation chain', () => {
    const { derived, warnings } = derive();
    expect(warnings).toEqual([]);
    expect(derived.total_debt.value).toBe(350); // 60 + 240 + 50 leases
    expect(derived.total_debt.factIds).toEqual([
      'e:borrowings_current:FY2025',
      'e:borrowings_noncurrent:FY2025',
      'e:lease_liabilities:FY2025',
    ]);
    expect(derived.net_debt.value).toBe(250);
    expect(derived.fcf.value).toBe(130); // 180 − 40 − 10
    expect(derived.ebitda.value).toBe(200);
    expect(derived.tax_rate.value).toBeCloseTo(30 / 140);
    expect(derived.nopat.value).toBeCloseTo(150 * (1 - 30 / 140));
    expect(derived.invested_capital.value).toBe(750);
    expect(derived.book_value_per_share.value).toBe(24);
    expect(derived.fcf.method).toBe('derived');
  });

  it('total debt with and without leases', () => {
    expect(derive({}, {}, { includeLeasesInDebt: false }).derived.total_debt.value).toBe(300);
    const split = derive(
      {},
      { lease_liabilities: undefined, lease_liabilities_current: 10, lease_liabilities_noncurrent: 30 },
    );
    expect(split.derived.total_debt.value).toBe(340);
  });

  it('missing leases are excluded with a warning', () => {
    const { derived, warnings } = derive({}, { lease_liabilities: undefined });
    expect(derived.total_debt.value).toBe(300);
    expect(warnings[0]).toMatch(/Lease liabilities not reported/);
  });

  it('net cash is negative', () => {
    expect(derive({}, { cash: 500 }).derived.net_debt.value).toBe(-150);
  });

  it('no borrowings reported → debt-based concepts stay null, never 0', () => {
    const { derived } = derive({}, { borrowings_current: undefined, borrowings_noncurrent: undefined });
    expect(derived.total_debt.value).toBeNull();
    expect(derived.net_debt.value).toBeNull();
    expect(derived.invested_capital.value).toBeNull();
  });

  it('capex sign is normalized and intangibles are optional', () => {
    expect(derive({ capex_ppe: -40, capex_intangibles: -10 }).derived.fcf.value).toBe(130);
    expect(derive({ capex_intangibles: undefined }).derived.fcf.value).toBe(140);
    expect(derive({ capex_ppe: undefined }).derived.fcf.value).toBeNull();
  });

  it('EBITDA is null when D&A is not reported', () => {
    expect(derive({ depreciation_amortisation: undefined }).derived.ebitda.value).toBeNull();
  });

  it('tax rate is clamped to [0, 0.5] and falls back to 0.206 when PBT ≤ 0', () => {
    expect(derive({ income_tax: 100 }).derived.tax_rate.value).toBe(0.5);
    const loss = derive({ profit_before_tax: -10, income_tax: 2 });
    expect(loss.derived.tax_rate.value).toBe(0.206);
    expect(loss.warnings[0]).toMatch(/falls back to the statutory 0.206/);
    expect(derive({ profit_before_tax: undefined }).derived.tax_rate.value).toBeNull();
  });

  it('book value per share needs positive shares', () => {
    expect(derive({}, { shares_outstanding: 0 }).derived.book_value_per_share.value).toBeNull();
  });
});
