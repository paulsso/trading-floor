/**
 * Synthetic Börsdata API payloads (shapes from the official Swagger spec).
 * FICTIONAL instruments; real Börsdata responses must never be committed.
 */

export const COUNTRIES = {
  countries: [
    { id: 1, name: 'Sverige' },
    { id: 2, name: 'Norge' },
  ],
};
export const SECTORS = {
  sectors: [
    { id: 10, name: 'Industri' },
    { id: 11, name: 'Finans & Fastighet' },
  ],
};
export const BRANCHES = {
  branches: [
    { id: 100, name: 'Maskiner', sectorId: 10 },
    { id: 101, name: 'Banker', sectorId: 11 },
    { id: 102, name: 'Fastighetsbolag', sectorId: 11 },
  ],
};

const inst = (insId, ticker, name, branchId, extra = {}) => ({
  insId,
  name,
  urlName: name.toLowerCase(),
  instrument: 0,
  isin: `SE000000${insId}`,
  ticker,
  yahoo: `${ticker.replace(' ', '-')}.ST`,
  sectorId: branchId === 100 ? 10 : 11,
  marketId: 1,
  branchId,
  countryId: 1,
  listingDate: '2000-01-01T00:00:00',
  stockPriceCurrency: 'SEK',
  reportCurrency: 'SEK',
  ...extra,
});

export const INSTRUMENTS = {
  instruments: [
    inst(1, 'NVRK B', 'Nordverk Industri', 100),
    inst(2, 'MASK A', 'Maskinhuset', 100),
    inst(3, 'TRYK B', 'Tryckluft Nordic', 100, { reportCurrency: 'EUR' }),
    inst(4, 'TINY', 'Tiny Maskin', 100),
    inst(5, 'FJBK A', 'Fjällbanken', 101),
    inst(6, 'FAST', 'Fastighets AB Exempel', 102),
    inst(7, 'NVRK PREF', 'Nordverk Pref', 100, { instrument: 1 }),
    inst(8, 'NORX', 'Norsk Industri', 100, { countryId: 2 }),
  ],
};

/** One Börsdata report row; money in millions. */
export const report = (year, period, overrides = {}) => ({
  year,
  period,
  revenues: 1000,
  gross_Income: 400,
  operating_Income: 150,
  profit_Before_Tax: 125,
  profit_To_Equity_Holders: 100,
  earnings_Per_Share: 5,
  number_Of_Shares: 20,
  dividend: 2,
  intangible_Assets: 0,
  tangible_Assets: 0,
  financial_Assets: 0,
  non_Current_Assets: 0,
  cash_And_Equivalents: 50,
  current_Assets: 0,
  total_Assets: 900,
  total_Equity: 400,
  non_Current_Liabilities: 0,
  current_Liabilities: 0,
  total_Liabilities_And_Equity: 900,
  net_Debt: 250,
  cash_Flow_From_Operating_Activities: 180,
  cash_Flow_From_Investing_Activities: -40,
  cash_Flow_From_Financing_Activities: -100,
  cash_Flow_For_The_Year: 40,
  free_Cash_Flow: 150,
  stock_Price_Average: 90,
  stock_Price_High: 110,
  stock_Price_Low: 70,
  report_Start_Date: `${year}-01-01T00:00:00`,
  report_End_Date: period === 5 ? `${year}-12-31T00:00:00` : `${year}-09-30T00:00:00`,
  broken_Fiscal_Year: false,
  currency: 'SEK',
  currency_Ratio: 1,
  net_Sales: 990,
  report_Date: `${year + (period === 5 ? 1 : 0)}-02-10T00:00:00`,
  ...overrides,
});

export const REPORTS_NVRK = {
  instrument: 1,
  reportsYear: [report(2024, 5, { earnings_Per_Share: 4.5 }), report(2025, 5)],
  reportsR12: [report(2026, 3, { earnings_Per_Share: 5.2 }), report(2026, 2)],
  reportsQuarter: [report(2026, 3, { total_Equity: 420 }), report(2026, 2)],
};

export const KPI_META = {
  kpiHistoryMetadatas: [
    { kpiId: 2, nameSv: 'P/E', nameEn: 'P/E', format: '', isString: false },
    { kpiId: 32, nameSv: 'EBITDA-marginal', nameEn: 'EBITDA margin', format: '%', isString: false },
    { kpiId: 54, nameSv: 'EBITDA', nameEn: 'EBITDA', format: 'M', isString: false },
  ],
};

export const EBITDA_YEAR = {
  kpiId: 54,
  reportTime: 'year',
  priceValue: 'mean',
  values: [{ y: 2025, p: 5, v: 210 }],
};
export const EBITDA_R12 = {
  kpiId: 54,
  reportTime: 'r12',
  priceValue: 'mean',
  values: [{ y: 2026, p: 3, v: 220 }],
};

const closes = (ins, list) => ({
  instrument: ins,
  stockPricesList: list.map(([d, c]) => ({ d, c, h: c, l: c, o: c, v: 1 })),
});

export const RECENT_PRICES = {
  stockPricesArrayList: [
    closes(1, [
      ['2026-12-11', 102],
      ['2026-12-10', 100],
    ]),
    closes(2, [
      ['2026-12-10', 50],
      ['2026-12-11', 49],
    ]),
    closes(3, [['2026-12-11', 300]]),
    closes(4, [['2026-12-11', 5]]),
  ],
};

export const PEER_REPORTS = {
  reportList: [
    { instrument: 1, reportsR12: [report(2026, 3, { number_Of_Shares: 20 })], reportsYear: [] },
    { instrument: 2, reportsR12: [report(2026, 3, { number_Of_Shares: 30 })], reportsYear: [] },
    { instrument: 3, reportsR12: [], reportsYear: [report(2025, 5, { number_Of_Shares: 8 })] },
    { instrument: 4, reportsR12: [report(2026, 3, { number_Of_Shares: 0.1 })], reportsYear: [] },
  ],
};

export const HISTORY_NVRK = {
  instrument: 1,
  stockPricesList: [
    { d: '2025-12-30', c: 95, h: 0, l: 0, o: 0, v: 0 },
    { d: '2024-12-30', c: 80, h: 0, l: 0, o: 0, v: 0 },
    { d: '2026-12-11', c: null, h: 0, l: 0, o: 0, v: 0 },
  ],
};

/**
 * Fake BorsdataClient: routes paths to payloads and records calls.
 * @param {Record<string, unknown>} [overrides] path → body (or Error to throw)
 */
export function fakeClient(overrides = {}) {
  const routes = {
    '/v1/instruments': INSTRUMENTS,
    '/v1/countries': COUNTRIES,
    '/v1/sectors': SECTORS,
    '/v1/branches': BRANCHES,
    '/v1/instruments/kpis/metadata': KPI_META,
    '/v1/instruments/1/reports': REPORTS_NVRK,
    '/v1/instruments/1/kpis/54/year/mean/history': EBITDA_YEAR,
    '/v1/instruments/1/kpis/54/r12/mean/history': EBITDA_R12,
    '/v1/instruments/stockprices': RECENT_PRICES,
    '/v1/instruments/reports': PEER_REPORTS,
    '/v1/instruments/1/stockprices': HISTORY_NVRK,
    ...overrides,
  };
  const calls = [];
  return {
    calls,
    async get(path, query = {}) {
      calls.push({ path, query });
      const body = routes[path];
      if (body instanceof Error) throw body;
      if (body === undefined) throw new Error(`fakeClient: no route for ${path}`);
      return structuredClone(body);
    },
    stats: () => ({ callsToday: calls.length, day: '2026-12-13', dailySoftLimit: 10000 }),
  };
}
