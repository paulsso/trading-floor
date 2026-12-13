// @ts-check
/**
 * Builds packages/providers/src/fixtures/*.json for MockProvider.
 *
 * - Watchlist (Volvo, Ericsson, Saab): REAL figures from ESEF annual reports
 *   and yearly average closes, read from watchlist-source.json.
 * - Archetypes required by spec §12 (peer group, bank, investment company,
 *   real estate, EUR reporter, cyclical at peak, loss-maker): FICTIONAL
 *   companies with invented but internally consistent numbers.
 *
 *   node packages/providers/scripts/build-fixtures.js
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const OUT = fileURLToPath(new URL('../src/fixtures/', import.meta.url));
const source = JSON.parse(readFileSync(`${HERE}watchlist-source.json`, 'utf8'));

const PRICE_DATE = '2026-12-11';
const YEARS = [2022, 2023, 2024, 2025];
const REAL_NOTE =
  'Real figures from ESEF annual reports FY2022–FY2025 (filings.xbrl.org); R12 = FY2025 until quarterly extraction exists. Prices: last close 2026-12-11 and yearly average closes (Avanza). Mock mode: no live updates.';
const FICTIONAL_NOTE = 'Fictional company: invented numbers for development and tests only.';

/** @typedef {Record<string, number>} Facts */

// ---------------------------------------------------------------- real watchlist

/**
 * @param {string} key
 * @param {{ id: string, name: string, sectorId: string, branchId: string, instruments: Array<{ id: string, ticker: string, isin: string, shareClass: string|null }>, peers?: string[] }} meta
 */
function realFixture(key, meta) {
  const c = source.companies[key];
  return {
    _note: REAL_NOTE,
    entity: {
      id: c.lei,
      lei: c.lei,
      name: meta.name,
      country: 'SE',
      sectorId: meta.sectorId,
      branchId: meta.branchId,
    },
    instruments: meta.instruments.map((i) => {
      const p = c.prices[i.id];
      return {
        id: i.id,
        ticker: i.ticker,
        isin: i.isin,
        shareClass: i.shareClass,
        currency: 'SEK',
        type: 'share',
        segment: 'large',
        price: p.last,
        previousClose: p.prev,
        priceDate: p.lastDate,
        shares: null,
        votesPerShare: null,
        avgPrices: Object.fromEntries(YEARS.filter((y) => p.avg[y] !== undefined).map((y) => [y, p.avg[y]])),
      };
    }),
    years: YEARS.map((fy) => {
      const y = c.years[String(fy)];
      return {
        fiscalYear: fy,
        periodEnd: `${fy}-12-31`,
        publishedAt: null,
        flows: y.flows,
        instants: y.instants,
        source: {
          method: 'xbrl',
          label: `ESEF annual report ${fy}`,
          url: y.filing?.viewerUrl ?? null,
          filing: y.filing?.fxoId ?? null,
        },
      };
    }),
    elements: c.elements,
    peers: meta.peers ?? [],
    calendar: null,
    holdings: null,
    dataNote: REAL_NOTE,
    warnings: c.notes.filter((/** @type {string} */ n) => /inflates|N\/A/.test(n)),
    notes: c.notes,
  };
}

// ---------------------------------------------------------------- fictional archetypes

/**
 * @typedef {Object} FictionSpec
 * @property {string} id                instrument id
 * @property {string} ticker
 * @property {string} name
 * @property {string} sectorId
 * @property {string} branchId
 * @property {string} [segment]
 * @property {string} [currency]
 * @property {number} shares
 * @property {number} revenue2022
 * @property {number[]} growth          revenue growth 2023..2025 (3 values)
 * @property {number[]} netMargin       2022..2025 (4 values)
 * @property {number} [daRatio]         D&A ÷ revenue
 * @property {number} [payout]
 * @property {number} equityToRevenue
 * @property {number} debtToEquity
 * @property {number} cashToRevenue
 * @property {number} cfoToRevenue
 * @property {number} capexToRevenue
 * @property {number[]} pe              average P/E per year 2022..2025 (for yearly average prices)
 * @property {number} currentPe         price ÷ FY2025 EPS (or P/S when loss-making)
 * @property {number} [priceToSales]    used for loss-making companies
 * @property {number} dayChange
 * @property {string[]} [peers]
 * @property {number} [navPremium]      NAV per share = price ÷ (1 + navPremium) (negative = discount)
 * @property {number} [pmeRatio]        earnings from property management ÷ revenue
 */

/** @param {FictionSpec} s */
function fictionalFixture(s) {
  const r2 = (/** @type {number} */ x) => Math.round(x * 100) / 100;
  const revenue = [s.revenue2022];
  s.growth.forEach((g) => revenue.push(revenue[revenue.length - 1] * (1 + g)));
  const years = YEARS.map((fy, i) => {
    const rev = revenue[i];
    const net = rev * s.netMargin[i];
    const pbt = net / 0.794;
    const tax = pbt - net;
    const ebit = pbt * 1.05;
    const equity = rev * s.equityToRevenue * (1 + 0.04 * i);
    const debt = equity * s.debtToEquity;
    const eps = net / s.shares;
    /** @type {Facts} */
    const flows = {
      revenue: Math.round(rev),
      ebit: Math.round(ebit),
      depreciation_amortisation: Math.round(rev * (s.daRatio ?? 0.04)),
      profit_before_tax: Math.round(pbt),
      income_tax: Math.round(tax),
      net_income_owners: Math.round(net),
      eps_basic: r2(eps),
      cfo: Math.round(rev * s.cfoToRevenue),
      capex_ppe: Math.round(rev * s.capexToRevenue),
      capex_intangibles: Math.round(rev * s.capexToRevenue * 0.2),
    };
    if (s.payout && eps > 0) flows.dps = r2(eps * s.payout);
    if (s.pmeRatio) flows.property_mgmt_earnings = Math.round(rev * s.pmeRatio);
    /** @type {Facts} */
    const instants = {
      cash: Math.round(rev * s.cashToRevenue),
      total_assets: Math.round(equity + debt * 1.4),
      total_liabilities: Math.round(debt * 1.4),
      total_equity: Math.round(equity),
      equity_owners: Math.round(equity * 0.98),
      borrowings_current: Math.round(debt * 0.3),
      borrowings_noncurrent: Math.round(debt * 0.6),
      lease_liabilities: Math.round(debt * 0.1),
      shares_outstanding: s.shares,
    };
    return {
      fiscalYear: fy,
      periodEnd: `${fy}-12-31`,
      publishedAt: `${fy + 1}-02-12`,
      flows,
      instants,
      source: { method: 'mock', label: `Fictional annual report ${fy}`, url: null, filing: null },
    };
  });

  const epsAt = (/** @type {number} */ i) => years[i].flows.eps_basic;
  const salesPerShare = (/** @type {number} */ i) => revenue[i] / s.shares;
  const priceFor = (/** @type {number} */ i, /** @type {number} */ pe) =>
    epsAt(i) > 0 && pe > 0 ? epsAt(i) * pe : salesPerShare(i) * (s.priceToSales ?? 2);
  const price = r2(priceFor(3, s.currentPe));
  if (s.navPremium !== undefined) {
    const nav = r2(price / (1 + s.navPremium));
    for (const y of years) y.instants.nav_per_share = r2(nav * (0.85 + 0.05 * (y.fiscalYear - 2022)));
  }

  return {
    _note: FICTIONAL_NOTE,
    entity: {
      id: `mock-${s.id}`,
      lei: null,
      name: s.name,
      country: 'SE',
      sectorId: s.sectorId,
      branchId: s.branchId,
    },
    instruments: [
      {
        id: s.id,
        ticker: s.ticker,
        isin: null,
        shareClass: /\s[AB]$/.test(s.ticker) ? s.ticker.slice(-1) : null,
        currency: s.currency ?? 'SEK',
        type: 'share',
        segment: s.segment ?? 'mid',
        price,
        previousClose: r2(price / (1 + s.dayChange)),
        priceDate: PRICE_DATE,
        shares: null,
        votesPerShare: null,
        avgPrices: Object.fromEntries(YEARS.map((y, i) => [y, r2(priceFor(i, s.pe[i]))])),
      },
    ],
    years,
    elements: {},
    peers: s.peers ?? [],
    calendar: { nextReport: '2027-02-04', nextExDividend: s.payout ? '2027-04-28' : null },
    holdings: { insider: [], shorts: [], shareCounts: [] },
    dataNote: FICTIONAL_NOTE,
    warnings: [],
    notes: [],
  };
}

const flat = (/** @type {number} */ v, n = 4) => Array(n).fill(v);
const machinery = ['nvrk-b', 'mask-a', 'tryk-b', 'verk'];

/** @type {FictionSpec[]} */
const fictional = [
  // Peer group (machinery): exercises the peers signal basis.
  {
    id: 'nvrk-b',
    ticker: 'NVRK B',
    name: 'Nordverk Industri AB',
    sectorId: 'industrials',
    branchId: 'machinery',
    segment: 'large',
    shares: 1_200_000_000,
    revenue2022: 90e9,
    growth: [0.06, 0.04, 0.03],
    netMargin: [0.12, 0.13, 0.13, 0.135],
    payout: 0.5,
    equityToRevenue: 0.55,
    debtToEquity: 0.4,
    cashToRevenue: 0.1,
    cfoToRevenue: 0.17,
    capexToRevenue: 0.04,
    pe: [18, 20, 22, 21],
    currentPe: 24,
    dayChange: 0.008,
    peers: machinery.filter((p) => p !== 'nvrk-b'),
  },
  {
    id: 'mask-a',
    ticker: 'MASK A',
    name: 'Maskinhuset AB',
    sectorId: 'industrials',
    branchId: 'machinery',
    shares: 400_000_000,
    revenue2022: 24e9,
    growth: [0.03, 0.02, 0.02],
    netMargin: flat(0.09),
    payout: 0.45,
    equityToRevenue: 0.5,
    debtToEquity: 0.5,
    cashToRevenue: 0.08,
    cfoToRevenue: 0.13,
    capexToRevenue: 0.035,
    pe: flat(14),
    currentPe: 13,
    dayChange: -0.004,
    peers: machinery.filter((p) => p !== 'mask-a'),
  },
  {
    id: 'tryk-b',
    ticker: 'TRYK B',
    name: 'Tryckluft Nordic AB',
    sectorId: 'industrials',
    branchId: 'machinery',
    shares: 500_000_000,
    revenue2022: 38e9,
    growth: [0.05, 0.05, 0.04],
    netMargin: flat(0.15),
    payout: 0.5,
    equityToRevenue: 0.6,
    debtToEquity: 0.3,
    cashToRevenue: 0.12,
    cfoToRevenue: 0.2,
    capexToRevenue: 0.04,
    pe: flat(27),
    currentPe: 28,
    dayChange: 0.012,
    peers: machinery.filter((p) => p !== 'tryk-b'),
  },
  {
    id: 'verk',
    ticker: 'VERK',
    name: 'Verktygsbolaget AB',
    sectorId: 'industrials',
    branchId: 'machinery',
    segment: 'small',
    shares: 150_000_000,
    revenue2022: 8e9,
    growth: [0.02, 0.01, 0.02],
    netMargin: flat(0.07),
    payout: 0.4,
    equityToRevenue: 0.45,
    debtToEquity: 0.6,
    cashToRevenue: 0.06,
    cfoToRevenue: 0.1,
    capexToRevenue: 0.03,
    pe: flat(16),
    currentPe: 15,
    dayChange: 0.002,
    peers: machinery.filter((p) => p !== 'verk'),
  },
  // Bank: leverage is the business model (no leverage flag), low P/E vs its history.
  {
    id: 'fjbk-a',
    ticker: 'FJBK A',
    name: 'Fjällbanken AB',
    sectorId: 'financials',
    branchId: 'banks',
    segment: 'large',
    shares: 2_100_000_000,
    revenue2022: 60e9,
    growth: [0.12, 0.03, -0.02],
    netMargin: [0.42, 0.47, 0.46, 0.45],
    payout: 0.6,
    equityToRevenue: 3.2,
    debtToEquity: 8,
    cashToRevenue: 3,
    cfoToRevenue: 0.5,
    capexToRevenue: 0.01,
    pe: [11, 10, 10.5, 10],
    currentPe: 7,
    dayChange: -0.006,
  },
  // Investment company: valued on NAV, trades at a 22% discount.
  {
    id: 'invh-b',
    ticker: 'INVH B',
    name: 'Investa Holding AB',
    sectorId: 'financials',
    branchId: 'investment_companies',
    segment: 'large',
    shares: 300_000_000,
    revenue2022: 12e9,
    growth: [0.1, -0.2, 0.15],
    netMargin: [0.9, 0.85, 0.8, 0.9],
    payout: 0.25,
    equityToRevenue: 9,
    debtToEquity: 0.1,
    cashToRevenue: 0.5,
    cfoToRevenue: 0.3,
    capexToRevenue: 0.001,
    pe: [8, 9, 12, 9],
    currentPe: 8,
    dayChange: 0.003,
    navPremium: -0.22,
  },
  // Real estate: P/E distorted by unrealized value changes; NAV and earnings from property management.
  {
    id: 'stad-b',
    ticker: 'STAD B',
    name: 'Stadsfastigheter AB',
    sectorId: 'real_estate',
    branchId: 'residential',
    shares: 250_000_000,
    revenue2022: 5e9,
    growth: [0.05, 0.04, 0.03],
    netMargin: [1.2, -0.6, 0.3, 0.9],
    daRatio: 0.01,
    payout: 0.2,
    equityToRevenue: 6,
    debtToEquity: 1.1,
    cashToRevenue: 0.1,
    cfoToRevenue: 0.35,
    capexToRevenue: 0.05,
    pe: [6, 0, 30, 9],
    currentPe: 7,
    dayChange: -0.002,
    navPremium: -0.3,
    pmeRatio: 0.45,
  },
  // Company reporting (and quoted) in EUR.
  {
    id: 'nskg',
    ticker: 'NSKG',
    name: 'Nordskog Oyj',
    sectorId: 'materials',
    branchId: 'forestry',
    currency: 'EUR',
    shares: 320_000_000,
    revenue2022: 2.4e9,
    growth: [-0.05, 0.03, 0.04],
    netMargin: [0.1, 0.06, 0.07, 0.08],
    payout: 0.5,
    equityToRevenue: 1.1,
    debtToEquity: 0.35,
    cashToRevenue: 0.07,
    cfoToRevenue: 0.14,
    capexToRevenue: 0.06,
    pe: [12, 16, 15, 14],
    currentPe: 14,
    dayChange: 0.005,
  },
  // Cyclical at peak earnings: FY2025 EPS far above history, so P/E sits at the bottom of its range.
  {
    id: 'stal-b',
    ticker: 'STAL B',
    name: 'Stålfors AB',
    sectorId: 'materials',
    branchId: 'steel',
    shares: 1_000_000_000,
    revenue2022: 55e9,
    growth: [-0.08, 0.1, 0.3],
    netMargin: [0.05, 0.03, 0.08, 0.2],
    payout: 0.4,
    equityToRevenue: 0.8,
    debtToEquity: 0.3,
    cashToRevenue: 0.12,
    cfoToRevenue: 0.15,
    capexToRevenue: 0.05,
    pe: [12, 18, 10, 5],
    currentPe: 3.5,
    dayChange: -0.015,
  },
  // Loss-making growth company: P/E, Graham, DCF all N/A.
  {
    id: 'moln',
    ticker: 'MOLN',
    name: 'Molnlabs AB',
    sectorId: 'technology',
    branchId: 'software',
    segment: 'small',
    shares: 300_000_000,
    revenue2022: 1.2e9,
    growth: [0.4, 0.35, 0.3],
    netMargin: [-0.3, -0.22, -0.15, -0.08],
    daRatio: 0.06,
    equityToRevenue: 1.4,
    debtToEquity: 0.1,
    cashToRevenue: 0.9,
    cfoToRevenue: -0.03,
    capexToRevenue: 0.05,
    pe: flat(0),
    currentPe: 0,
    priceToSales: 6,
    dayChange: 0.031,
  },
];

const real = [
  realFixture('volvo', {
    id: 'volvo',
    name: 'AB Volvo',
    sectorId: 'industrials',
    branchId: 'heavy_vehicles',
    instruments: [
      { id: 'volv-b', ticker: 'VOLV B', isin: 'SE0000115446', shareClass: 'B' },
      { id: 'volv-a', ticker: 'VOLV A', isin: 'SE0000115420', shareClass: 'A' },
    ],
  }),
  realFixture('ericsson', {
    id: 'ericsson',
    name: 'Telefonaktiebolaget LM Ericsson',
    sectorId: 'technology',
    branchId: 'telecom_equipment',
    instruments: [{ id: 'eric-b', ticker: 'ERIC B', isin: 'SE0000108656', shareClass: 'B' }],
  }),
  realFixture('saab', {
    id: 'saab',
    name: 'Saab AB',
    sectorId: 'industrials',
    branchId: 'aerospace_defence',
    instruments: [{ id: 'saab-b', ticker: 'SAAB B', isin: 'SE0021921269', shareClass: 'B' }],
  }),
];

mkdirSync(OUT, { recursive: true });
for (const f of readdirSync(OUT)) if (f.endsWith('.json')) rmSync(`${OUT}${f}`);
const all = [...real, ...fictional.map(fictionalFixture)];
for (const fixture of all) {
  const file = `${fixture.instruments[0].id}.json`;
  writeFileSync(`${OUT}${file}`, JSON.stringify(fixture, null, 2) + '\n');
  console.log(`wrote ${file}`);
}

// Static index so bundlers (and Node) can load fixtures without filesystem access.
const ident = (/** @type {string} */ id) => `f_${id.replace(/[^a-z0-9]/g, '_')}`;
const index = [
  '// @ts-check',
  '// Generated by scripts/build-fixtures.js. Do not edit by hand.',
  ...all.map(
    (f) => `import ${ident(f.instruments[0].id)} from './${f.instruments[0].id}.json' with { type: 'json' };`,
  ),
  '',
  '/** JSON is typed too precisely for the Fixture typedef, so it is cast through unknown. */',
  `export const FIXTURES = /** @type {import('../MockProvider.js').Fixture[]} */ (/** @type {unknown} */ ([${all.map((f) => ident(f.instruments[0].id)).join(', ')}]));`,
  '',
].join('\n');
writeFileSync(`${OUT}index.js`, index);
console.log('wrote index.js');
