import { readFileSync } from 'node:fs';
import { deriveConcepts, fact } from '../src/index.js';

export const DOMAIN = JSON.parse(
  readFileSync(new URL('../../../config/domain.json', import.meta.url), 'utf8'),
);
export const THRESHOLDS = JSON.parse(
  readFileSync(new URL('../../../config/thresholds.json', import.meta.url), 'utf8'),
);
export const DERIVE = { includeLeasesInDebt: true, fallbackTaxRate: 0.206, maxTaxRate: 0.5 };

/** @param {Record<string, number|null|undefined>} values @param {string} tag */
export function facts(values, tag = 'FY2025') {
  return Object.fromEntries(
    Object.entries(values)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => [k, fact(v, [`e:${k}:${tag}`], 'xbrl', 0.99)]),
  );
}

/** Flows and instants of a simple, healthy company (SEK). */
export const BASE_FLOWS = {
  revenue: 1000,
  ebit: 150,
  depreciation_amortisation: 50,
  profit_before_tax: 140,
  income_tax: 30,
  net_income_owners: 110,
  eps_basic: 5.5,
  cfo: 180,
  capex_ppe: 40,
  capex_intangibles: 10,
  dps: 2,
};
export const BASE_INSTANTS = {
  cash: 100,
  total_equity: 500,
  equity_owners: 480,
  borrowings_current: 60,
  borrowings_noncurrent: 240,
  lease_liabilities: 50,
  shares_outstanding: 20,
};

/**
 * A FinancialSnapshot built from plain numbers with derived concepts computed.
 * @param {{ flows?: object, instants?: object, price?: number|null, sector?: object, r12YearAgo?: object, overrides?: object }} [opts]
 */
export function makeSnapshot({
  flows = {},
  instants = {},
  price = 110,
  sector,
  r12YearAgo,
  overrides = {},
} = {}) {
  const r12 = facts({ ...BASE_FLOWS, ...flows });
  const latest = facts({ ...BASE_INSTANTS, ...instants });
  const { derived, warnings } = deriveConcepts({ flows: r12, instants: latest }, DERIVE);
  const shares = latest.shares_outstanding?.value ?? null;
  return {
    instrumentId: 'test-b',
    entityId: 'test',
    ticker: 'TEST B',
    name: 'Test AB',
    isin: null,
    segment: 'large',
    currency: 'SEK',
    priceDate: '2026-12-11',
    price,
    previousClose: price,
    marketCap: price !== null && shares !== null ? price * shares : null,
    shareClasses: [],
    sector: sector ?? { sectorId: 'industrials', branchId: 'machinery', profileId: null },
    r12,
    latest,
    derived,
    r12YearAgo: r12YearAgo ? facts(r12YearAgo, 'FY2024') : undefined,
    fundamentalsAsOf: { periodEnd: '2025-12-31', publishedAt: null, label: 'FY2025' },
    dataNote: null,
    warnings,
    ...overrides,
  };
}
