// @ts-check
/**
 * Generates the synthetic MockProvider fixtures in src/data/fixtures/.
 * All companies are FICTIONAL; numbers are plausible but invented. Real
 * Börsdata data must never be committed (its terms forbid redistribution).
 *
 *   node scripts/make-fixtures.js
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../src/data/fixtures/', import.meta.url));
const FIRST_YEAR = 2016;
const LAST_YEAR = 2025;
const TTM_YEAR = 2026;
const TTM_QUARTER = 3;
const TTM_END = '2026-09-30';
const AS_OF = '2026-12-11';

/**
 * @typedef {Object} Spec
 * @property {string} ticker
 * @property {string} name
 * @property {string} sector
 * @property {string} industry
 * @property {string} [reportCurrency]
 * @property {number} shares
 * @property {number} revenue0          revenue in FIRST_YEAR
 * @property {number[]} growth          yearly revenue growth, FIRST_YEAR+1..TTM (10 values)
 * @property {number[]} netMargin       net margin per year incl. TTM (11 values)
 * @property {number} ebitMargin        added on top of net margin
 * @property {number} da                D&A as share of revenue
 * @property {number} payout            dividend payout ratio (0 = none)
 * @property {number} equityToRevenue
 * @property {number} debtToEquity
 * @property {number} cashToRevenue
 * @property {number} ocfToRevenue
 * @property {number} capexToRevenue
 * @property {number[]} pe              price/earnings per year incl. now (11 values); used for price path
 * @property {number} [priceToSales]    used instead of P/E when earnings are negative
 * @property {number} dayChange         decimal
 * @property {string[]} peers
 * @property {{ forwardEps: number|null, epsGrowthRate: number|null, source: 'analyst'|'historical'|'none' }} [estimates]
 */

const r2 = (/** @type {number} */ x) => Math.round(x * 100) / 100;
const r0 = (/** @type {number} */ x) => Math.round(x);

/** @param {Spec} s */
function build(s) {
  const years = [];
  let revenue = s.revenue0;
  for (let i = 0; i <= LAST_YEAR - FIRST_YEAR + 1; i++) {
    if (i > 0) revenue *= 1 + s.growth[i - 1];
    years.push({ i, revenue });
  }
  const periods = years.map(({ i, revenue }) => {
    const net = revenue * s.netMargin[i];
    const ebit = net / 0.79 + revenue * s.ebitMargin;
    const pretax = net / 0.79;
    const equity = revenue * s.equityToRevenue * (1 + i * 0.03);
    const eps = net / s.shares;
    return {
      fiscalYear: i <= LAST_YEAR - FIRST_YEAR ? FIRST_YEAR + i : TTM_YEAR,
      revenue: r0(revenue),
      ebitda: r0(ebit + revenue * s.da),
      ebit: r0(ebit),
      pretaxIncome: r0(pretax),
      netIncome: r0(net),
      eps: r2(eps),
      dividendsPerShare: s.payout > 0 && eps > 0 ? r2(eps * s.payout) : 0,
      sharesOutstanding: s.shares,
      totalDebt: r0(equity * s.debtToEquity),
      cashAndEquivalents: r0(revenue * s.cashToRevenue),
      totalEquity: r0(equity),
      totalAssets: r0(equity * (1 + s.debtToEquity) * 1.15),
      operatingCashFlow: r0(revenue * s.ocfToRevenue),
      capex: -r0(revenue * s.capexToRevenue),
      freeCashFlow: r0(revenue * (s.ocfToRevenue - s.capexToRevenue)),
    };
  });

  const annual = periods.slice(0, -1).map((p) => ({
    period: 'annual',
    fiscalQuarter: null,
    endDate: `${p.fiscalYear}-12-31`,
    reportDate: `${p.fiscalYear + 1}-02-10`,
    ...p,
  }));
  const ttmP = periods[periods.length - 1];
  const ttm = [
    {
      period: 'ttm',
      fiscalQuarter: TTM_QUARTER,
      endDate: TTM_END,
      reportDate: '2026-10-24',
      ...ttmP,
    },
  ];
  const quarter = [{ ...ttm[0], period: 'quarter' }];

  // Monthly closes: price at each year end = EPS × P/E (or revenue/share × P/S
  // for loss years), interpolated geometrically within the year.
  /** @param {number} i */
  const anchor = (i) => {
    const p = periods[i];
    return p.eps > 0 && s.pe[i] > 0 ? p.eps * s.pe[i] : (p.revenue / s.shares) * (s.priceToSales ?? 2);
  };
  const priceHistory = [];
  for (let i = 0; i < periods.length - 1; i++) {
    const a = anchor(i);
    const b = anchor(i + 1);
    for (let m = 1; m <= 12; m++) {
      const year = FIRST_YEAR + i + 1;
      if (year > TTM_YEAR) break;
      const last = new Date(Date.UTC(year, m, 0)).getUTCDate();
      const date = `${year}-${String(m).padStart(2, '0')}-${last}`;
      if (date > AS_OF) break;
      priceHistory.push({ date, close: r2(a * Math.pow(b / a, m / 12)) });
    }
  }
  const firstYearEnd = { date: `${FIRST_YEAR}-12-30`, close: r2(anchor(0)) };
  priceHistory.unshift(firstYearEnd);
  const price = r2(anchor(periods.length - 1));
  const previousClose = r2(price / (1 + s.dayChange));
  priceHistory.push({ date: AS_OF, close: price });

  return {
    _comment: 'FICTIONAL company. Synthetic mock data for development and tests only.',
    quote: {
      ticker: s.ticker,
      price,
      previousClose,
      change: r2(price - previousClose),
      changePercent: Math.round(((price - previousClose) / previousClose) * 1e4) / 1e4,
      currency: 'SEK',
      asOf: AS_OF,
    },
    profile: {
      ticker: s.ticker,
      name: s.name,
      sector: s.sector,
      industry: s.industry,
      exchange: 'Stockholm',
      country: 'Sweden',
      currency: 'SEK',
      reportCurrency: s.reportCurrency ?? 'SEK',
    },
    statements: { annual, ttm, quarter },
    estimates: s.estimates ?? { forwardEps: null, epsGrowthRate: null, source: 'none' },
    peers: s.peers,
    priceHistory,
  };
}

const flat = (/** @type {number} */ v, n = 11) => Array(n).fill(v);

/** @type {Spec[]} */
const companies = [
  // Profitable large-cap industrial.
  {
    ticker: 'NVRK B',
    name: 'Nordverk Industri AB',
    sector: 'Industrials',
    industry: 'Machinery',
    shares: 4_870_000_000,
    revenue0: 101e9,
    growth: [0.06, 0.08, 0.05, -0.04, 0.12, 0.15, 0.07, 0.03, 0.04, 0.03],
    netMargin: [0.15, 0.155, 0.16, 0.16, 0.15, 0.165, 0.17, 0.175, 0.17, 0.168, 0.17],
    ebitMargin: 0.01,
    da: 0.04,
    payout: 0.5,
    equityToRevenue: 0.6,
    debtToEquity: 0.35,
    cashToRevenue: 0.1,
    ocfToRevenue: 0.21,
    capexToRevenue: 0.04,
    pe: [22, 24, 21, 26, 30, 32, 25, 28, 29, 30, 31],
    dayChange: 0.008,
    peers: ['MASK A', 'TRYK B', 'VERK'],
  },
  { ...peerOf('MASK A', 'Maskinhuset AB', 'Industrials', 'Machinery', 26e9, 0.11, 18, -0.004) },
  { ...peerOf('TRYK B', 'Tryckluft Nordic AB', 'Industrials', 'Machinery', 41e9, 0.14, 27, 0.012) },
  { ...peerOf('VERK', 'Verktygsbolaget AB', 'Industrials', 'Machinery', 9e9, 0.08, 15, 0.002) },

  // Bank: very high leverage is normal; must not trigger the leverage value-trap flag.
  {
    ticker: 'FJBK A',
    name: 'Fjällbanken AB',
    sector: 'Financials',
    industry: 'Banks',
    shares: 2_110_000_000,
    revenue0: 44e9,
    growth: [0.03, 0.02, 0.04, 0.01, 0.05, 0.12, 0.18, 0.04, -0.02, -0.03],
    netMargin: [0.42, 0.41, 0.43, 0.38, 0.41, 0.45, 0.5, 0.52, 0.49, 0.47, 0.46],
    ebitMargin: 0,
    da: 0.01,
    payout: 0.6,
    equityToRevenue: 3.4,
    debtToEquity: 8,
    cashToRevenue: 4,
    ocfToRevenue: 0.5,
    capexToRevenue: 0.01,
    pe: [12, 11, 10, 9, 11, 9, 8, 8.5, 9, 9.5, 9.8],
    dayChange: -0.006,
    peers: ['KUST', 'SPAR B'],
  },
  { ...peerOf('KUST', 'Kustbanken AB', 'Financials', 'Banks', 18e9, 0.4, 10, 0.003, { debtToEquity: 9 }) },
  { ...peerOf('SPAR B', 'Sparhuset AB', 'Financials', 'Banks', 27e9, 0.44, 11, -0.002, { debtToEquity: 7 }) },

  // Loss-making growth company: P/E, PEG, Graham all N/A.
  {
    ticker: 'MOLN',
    name: 'Molnlabs AB',
    sector: 'Technology',
    industry: 'Software',
    shares: 310_000_000,
    revenue0: 0.4e9,
    growth: [0.6, 0.55, 0.48, 0.52, 0.4, 0.35, 0.3, 0.28, 0.25, 0.22],
    netMargin: [-0.4, -0.35, -0.3, -0.28, -0.22, -0.2, -0.15, -0.12, -0.1, -0.08, -0.06],
    ebitMargin: 0,
    da: 0.06,
    payout: 0,
    equityToRevenue: 1.4,
    debtToEquity: 0.1,
    cashToRevenue: 0.9,
    ocfToRevenue: -0.02,
    capexToRevenue: 0.05,
    pe: flat(0),
    priceToSales: 6,
    dayChange: 0.031,
    peers: ['KODA', 'DATA B'],
  },
  { ...peerOf('KODA', 'Kodverket AB', 'Technology', 'Software', 2.1e9, 0.12, 35, 0.01) },
  { ...peerOf('DATA B', 'Datavind AB', 'Technology', 'Software', 5.4e9, 0.09, 28, -0.007) },

  // Cyclical at peak earnings: TTM EPS far above its history, so P/E sits in the bottom of its range.
  {
    ticker: 'STAL B',
    name: 'Stålfors AB',
    sector: 'Materials',
    industry: 'Steel',
    shares: 1_030_000_000,
    revenue0: 60e9,
    growth: [0.1, 0.12, -0.05, -0.12, 0.35, 0.3, -0.08, -0.06, 0.15, 0.25],
    netMargin: [0.04, 0.05, 0.06, 0.01, 0.02, 0.14, 0.18, 0.09, 0.07, 0.12, 0.2],
    ebitMargin: 0.01,
    da: 0.04,
    payout: 0.4,
    equityToRevenue: 0.85,
    debtToEquity: 0.3,
    cashToRevenue: 0.15,
    ocfToRevenue: 0.14,
    capexToRevenue: 0.05,
    pe: [14, 12, 10, 40, 25, 5, 4, 7, 9, 6, 3.2],
    dayChange: -0.015,
    peers: ['MALM', 'JERN B'],
  },
  { ...peerOf('MALM', 'Malmbruket AB', 'Materials', 'Steel', 31e9, 0.1, 8, 0.004) },
  {
    ...peerOf('JERN B', 'Järnvägs Stål Oy AB', 'Materials', 'Steel', 22e9, 0.08, 9, -0.011, {
      reportCurrency: 'EUR',
    }),
  },
];

/**
 * A simpler steady-state peer.
 * @param {string} ticker @param {string} name @param {string} sector @param {string} industry
 * @param {number} revenue @param {number} margin @param {number} pe @param {number} dayChange
 * @param {Partial<Spec>} [extra]
 * @returns {Spec}
 */
function peerOf(ticker, name, sector, industry, revenue, margin, pe, dayChange, extra = {}) {
  const isBank = sector === 'Financials';
  return {
    ticker,
    name,
    sector,
    industry,
    shares: Math.round(revenue / 40),
    revenue0: revenue / 1.4,
    growth: flat(0.035, 10),
    netMargin: flat(margin),
    ebitMargin: 0.01,
    da: 0.04,
    payout: 0.45,
    equityToRevenue: isBank ? 3 : 0.55,
    debtToEquity: 0.4,
    cashToRevenue: isBank ? 3 : 0.08,
    ocfToRevenue: margin + 0.05,
    capexToRevenue: 0.035,
    pe: flat(pe),
    dayChange,
    peers: [],
    ...extra,
  };
}

mkdirSync(OUT, { recursive: true });
for (const spec of companies) {
  const file = `${spec.ticker.replace(/\s+/g, '-')}.json`;
  writeFileSync(`${OUT}${file}`, JSON.stringify(build(spec), null, 2) + '\n');
  console.log(`wrote ${file}`);
}
