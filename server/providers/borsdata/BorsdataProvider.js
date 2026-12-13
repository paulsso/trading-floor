// @ts-check
import { UpstreamProvider } from '../UpstreamProvider.js';
import { UnknownTickerError } from '../../../src/data/errors.js';
import { normalizeTicker } from '../../../src/data/ticker.js';
import {
  INCOME_FIELDS,
  BALANCE_FIELDS,
  CASH_FLOW_FIELDS,
  pickFields,
} from '../../../src/data/statementFields.js';
import { mapSector } from './sectorMap.js';

/** @typedef {import('../../../src/data/types.js').Statement} Statement */
/** @typedef {import('../../../src/data/types.js').Quote} Quote */
/** @typedef {import('../../cache.js').TtlCache} TtlCache */
/** @typedef {import('./BorsdataClient.js').BorsdataClient} BorsdataClient */

/**
 * @typedef {Object} BdInstrument
 * @property {number} insId
 * @property {string} name
 * @property {string} ticker
 * @property {number} instrument      0 = ordinary share
 * @property {number|null} sectorId
 * @property {number|null} branchId
 * @property {number|null} marketId
 * @property {number|null} countryId
 * @property {string|null} stockPriceCurrency
 * @property {string|null} reportCurrency
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
export const TTL = Object.freeze({
  reference: 24 * HOUR, // instruments, countries, sectors, branches, KPI metadata
  reports: 12 * HOUR,
  kpis: 12 * HOUR,
  prices: 5 * MINUTE, // recent closes for quotes
  priceHistory: 12 * HOUR,
  peers: 12 * HOUR,
});

/** Börsdata money fields are in millions of the stock-price currency (default `original=0`). */
const MILLION = 1e6;
const YEAR_REPORTS = 10;
const R12_QUARTER_REPORTS = 8;
const FULL_YEAR_PERIOD = 5;
const ORDINARY_SHARE = 0;
const ARRAY_LIMIT = 50;
const PEER_COUNT = 8;
const QUOTE_LOOKBACK_DAYS = 14;
const SEARCH_LIMIT = 10;
/** Used if KPI metadata doesn't expose an obvious EBITDA entry (documented id for "EBITDA (M)"). */
const EBITDA_KPI_FALLBACK = 54;
const DAY_MS = 86_400_000;

/** Country names Börsdata may use per MARKET_COUNTRY setting. */
const COUNTRY_ALIASES = /** @type {Record<string, string[]>} */ ({
  sweden: ['sweden', 'sverige'],
  norway: ['norway', 'norge'],
  denmark: ['denmark', 'danmark'],
  finland: ['finland', 'suomi'],
});

/** @param {unknown} v */
const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
/** @param {unknown} v */
const millions = (v) => (n(v) === null ? null : /** @type {number} */ (v) * MILLION);
/** @param {unknown} v */
const isoDate = (v) => (typeof v === 'string' && v.length >= 10 ? v.slice(0, 10) : null);

/**
 * Börsdata adapter. Values come back converted to the stock-price currency
 * (Börsdata's default), in full units.
 */
export class BorsdataProvider extends UpstreamProvider {
  /**
   * @param {{ client: BorsdataClient, cache: TtlCache, country?: string, now?: () => number }} options
   */
  constructor(options) {
    super();
    this.client = options.client;
    this.cache = options.cache;
    this.country = (options.country ?? 'Sweden').toLowerCase();
    this.now = options.now ?? Date.now;
  }

  get name() {
    return 'borsdata';
  }

  status() {
    return { ...this.client.stats(), country: this.country };
  }

  // ---------------------------------------------------------------- reference data

  /** @returns {Promise<{ byTicker: Map<string, BdInstrument>, byId: Map<number, BdInstrument>, list: BdInstrument[] }>} */
  async #instruments() {
    const [instruments, countries] = await Promise.all([
      this.cache.wrap('bd:instruments', TTL.reference, () => this.client.get('/v1/instruments')),
      this.cache.wrap('bd:countries', TTL.reference, () => this.client.get('/v1/countries')),
    ]);
    const aliases = COUNTRY_ALIASES[this.country] ?? [this.country];
    const countryIds = new Set(
      (countries.countries ?? [])
        .filter((/** @type {{ name: string }} */ c) => aliases.includes(String(c.name).toLowerCase()))
        .map((/** @type {{ id: number }} */ c) => c.id),
    );
    if (!countryIds.size)
      console.warn(`[borsdata] no country matched "${this.country}"; using all instruments`);
    /** @type {BdInstrument[]} */
    const list = (instruments.instruments ?? []).filter(
      (/** @type {BdInstrument} */ i) =>
        i.instrument === ORDINARY_SHARE &&
        (!countryIds.size || countryIds.has(/** @type {number} */ (i.countryId))),
    );
    return {
      list,
      byTicker: new Map(list.map((i) => [normalizeTicker(i.ticker), i])),
      byId: new Map(list.map((i) => [i.insId, i])),
    };
  }

  /** @param {string} ticker @returns {Promise<BdInstrument>} */
  async #resolve(ticker) {
    const { byTicker } = await this.#instruments();
    const inst = byTicker.get(normalizeTicker(ticker));
    if (!inst) throw new UnknownTickerError(ticker);
    return inst;
  }

  async #names() {
    const [sectors, branches] = await Promise.all([
      this.cache.wrap('bd:sectors', TTL.reference, () => this.client.get('/v1/sectors')),
      this.cache.wrap('bd:branches', TTL.reference, () => this.client.get('/v1/branches')),
    ]);
    return {
      sector: new Map(
        (sectors.sectors ?? []).map((/** @type {{ id: number, name: string }} */ s) => [s.id, s.name]),
      ),
      branch: new Map(
        (branches.branches ?? []).map((/** @type {{ id: number, name: string }} */ b) => [b.id, b.name]),
      ),
    };
  }

  /** @returns {Promise<number>} */
  async #ebitdaKpiId() {
    const meta = await this.cache.wrap('bd:kpimeta', TTL.reference, () =>
      this.client.get('/v1/instruments/kpis/metadata'),
    );
    const match = (meta.kpiHistoryMetadatas ?? []).find(
      (/** @type {{ nameEn?: string, nameSv?: string }} */ k) =>
        [k.nameEn, k.nameSv].some((name) => /^ebitda\s*(\(m\))?$/i.test(String(name ?? '').trim())),
    );
    return match?.kpiId ?? EBITDA_KPI_FALLBACK;
  }

  // ---------------------------------------------------------------- reports

  /** @param {number} insId */
  #reports(insId) {
    return this.cache.wrap(`bd:reports:${insId}`, TTL.reports, () =>
      this.client.get(`/v1/instruments/${insId}/reports`, {
        maxYearCount: YEAR_REPORTS,
        maxR12QCount: R12_QUARTER_REPORTS,
      }),
    );
  }

  /**
   * EBITDA history keyed by `${year}:${period}` (year reports use period 5).
   * @param {number} insId @param {'year'|'r12'} reportType
   * @returns {Promise<Map<string, number>>}
   */
  async #ebitda(insId, reportType) {
    try {
      const kpiId = await this.#ebitdaKpiId();
      const body = await this.cache.wrap(`bd:kpi:${kpiId}:${insId}:${reportType}`, TTL.kpis, () =>
        this.client.get(`/v1/instruments/${insId}/kpis/${kpiId}/${reportType}/mean/history`, {
          maxCount: reportType === 'year' ? YEAR_REPORTS : R12_QUARTER_REPORTS,
        }),
      );
      /** @type {Map<string, number>} */
      const out = new Map();
      for (const v of body.values ?? []) {
        const value = millions(v.v);
        if (value !== null) out.set(`${v.y}:${reportType === 'year' ? FULL_YEAR_PERIOD : v.p}`, value);
      }
      return out;
    } catch (err) {
      console.warn(`[borsdata] EBITDA unavailable for ${insId}`, err);
      return new Map();
    }
  }

  /**
   * @param {string} ticker
   * @param {import('../../../src/data/types.js').StatementOptions|undefined} options
   * @param {string[]} fields
   * @returns {Promise<Statement[]>}
   */
  async #statements(ticker, options, fields) {
    const inst = await this.#resolve(ticker);
    const period = options?.period ?? 'annual';
    const body = await this.#reports(inst.insId);
    const rows =
      period === 'annual' ? body.reportsYear : period === 'ttm' ? body.reportsR12 : body.reportsQuarter;
    const needsEbitda = fields.includes('ebitda') && period !== 'quarter';
    const ebitda = needsEbitda
      ? await this.#ebitda(inst.insId, period === 'annual' ? 'year' : 'r12')
      : new Map();
    return [...(rows ?? [])]
      .sort((a, b) => b.year - a.year || b.period - a.period)
      .slice(0, options?.limit ?? YEAR_REPORTS)
      .map((r) => pickFields(mapReport(r, period, ebitda), fields));
  }

  /** @param {string} ticker @param {import('../../../src/data/types.js').StatementOptions} [options] */
  getIncomeStatements(ticker, options) {
    return this.#statements(ticker, options, INCOME_FIELDS);
  }

  /** @param {string} ticker @param {import('../../../src/data/types.js').StatementOptions} [options] */
  getBalanceSheets(ticker, options) {
    return this.#statements(ticker, options, BALANCE_FIELDS);
  }

  /** @param {string} ticker @param {import('../../../src/data/types.js').StatementOptions} [options] */
  getCashFlows(ticker, options) {
    return this.#statements(ticker, options, CASH_FLOW_FIELDS);
  }

  // ---------------------------------------------------------------- prices

  /** @param {string} ticker */
  async getQuote(ticker) {
    const [quote] = await this.getQuotes([ticker]);
    if (!quote) throw new UnknownTickerError(ticker);
    return quote;
  }

  /**
   * Last two closes per instrument from the array price endpoint (≤ 50 per call).
   * @param {string[]} tickers
   * @returns {Promise<Quote[]>}
   */
  async getQuotes(tickers) {
    const { byTicker } = await this.#instruments();
    const insts = [...new Set(tickers.map(normalizeTicker))]
      .map((t) => byTicker.get(t))
      .filter((i) => i !== undefined);
    const from = new Date(this.now() - QUOTE_LOOKBACK_DAYS * DAY_MS).toISOString().slice(0, 10);
    /** @type {Quote[]} */
    const quotes = [];
    for (let i = 0; i < insts.length; i += ARRAY_LIMIT) {
      const chunk = insts.slice(i, i + ARRAY_LIMIT);
      const ids = chunk.map((x) => x.insId).sort((a, b) => a - b);
      const body = await this.cache.wrap(`bd:recent:${ids.join(',')}:${from}`, TTL.prices, () =>
        this.client.get('/v1/instruments/stockprices', { instList: ids.join(','), from }),
      );
      const byId = new Map(
        (body.stockPricesArrayList ?? []).map(
          (/** @type {{ instrument: number, stockPricesList: any[] }} */ e) => [
            e.instrument,
            e.stockPricesList ?? [],
          ],
        ),
      );
      for (const inst of chunk) {
        const prices = [.../** @type {any[]} */ (byId.get(inst.insId) ?? [])].sort((a, b) =>
          String(a.d).localeCompare(String(b.d)),
        );
        quotes.push(toQuote(inst, prices));
      }
    }
    return quotes;
  }

  /** @param {string} ticker @param {{ years?: number }} [options] */
  async getPriceHistory(ticker, options = {}) {
    const inst = await this.#resolve(ticker);
    const years = Math.min(options.years ?? YEAR_REPORTS, 20);
    const from = new Date(this.now() - years * 365.25 * DAY_MS).toISOString().slice(0, 10);
    const body = await this.cache.wrap(`bd:history:${inst.insId}:${from}`, TTL.priceHistory, () =>
      this.client.get(`/v1/instruments/${inst.insId}/stockprices`, { from }),
    );
    return (body.stockPricesList ?? [])
      .map((/** @type {{ d: string, c: number }} */ p) => ({ date: isoDate(p.d), close: n(p.c) }))
      .filter((/** @type {{ date: string|null, close: number|null }} */ p) => p.date && p.close !== null)
      .sort((/** @type {{ date: string }} */ a, /** @type {{ date: string }} */ b) =>
        a.date.localeCompare(b.date),
      );
  }

  // ---------------------------------------------------------------- company

  /** @param {string} ticker */
  async getProfile(ticker) {
    const inst = await this.#resolve(ticker);
    const names = await this.#names();
    const sectorName = names.sector.get(/** @type {number} */ (inst.sectorId)) ?? null;
    const branchName = names.branch.get(/** @type {number} */ (inst.branchId)) ?? null;
    return {
      ticker: normalizeTicker(inst.ticker),
      name: inst.name,
      sector: mapSector(sectorName, branchName),
      industry: branchName,
      exchange: null,
      country: this.country.charAt(0).toUpperCase() + this.country.slice(1),
      currency: inst.stockPriceCurrency ?? 'SEK',
      reportCurrency: inst.reportCurrency ?? null,
    };
  }

  /** Börsdata has no analyst estimates; normalize() falls back to historical growth. */
  async getEstimates(/** @type {string} */ ticker) {
    await this.#resolve(ticker);
    return /** @type {const} */ ({ forwardEps: null, epsGrowthRate: null, source: 'none' });
  }

  /**
   * Same industry (branch), same country, ranked by closeness in market cap.
   * Uses one array reports call for up to 50 branch members.
   * @param {string} ticker
   */
  async getPeers(ticker) {
    const inst = await this.#resolve(ticker);
    return this.cache.wrap(`bd:peers:${inst.insId}`, TTL.peers, async () => {
      const { list } = await this.#instruments();
      const members = list.filter((i) => i.branchId === inst.branchId).slice(0, ARRAY_LIMIT);
      if (!members.some((m) => m.insId === inst.insId)) members[members.length - 1] = inst;
      const ids = members.map((m) => m.insId);
      const [reports, quotes] = await Promise.all([
        this.client.get('/v1/instruments/reports', {
          instList: ids.join(','),
          maxYearCount: 1,
          maxR12QCount: 1,
        }),
        this.getQuotes(members.map((m) => m.ticker)),
      ]);
      const priceByTicker = new Map(quotes.map((q) => [q.ticker, q.price]));
      const shares = new Map(
        (reports.reportList ?? []).map((/** @type {any} */ r) => {
          const latest = (r.reportsR12 ?? [])[0] ?? (r.reportsYear ?? [])[0];
          return [r.instrument, millions(latest?.number_Of_Shares)];
        }),
      );
      /** @param {BdInstrument} m */
      const mcap = (m) => {
        const price = priceByTicker.get(normalizeTicker(m.ticker));
        const s = shares.get(m.insId);
        return price && s ? price * s : null;
      };
      const self = mcap(inst);
      return members
        .filter((m) => m.insId !== inst.insId && mcap(m) !== null)
        .map((m) => ({
          ticker: normalizeTicker(m.ticker),
          distance: self ? Math.abs(Math.log(/** @type {number} */ (mcap(m)) / self)) : 0,
        }))
        .sort((a, b) => a.distance - b.distance)
        .slice(0, PEER_COUNT)
        .map((p) => p.ticker);
    });
  }

  // ---------------------------------------------------------------- search

  /** @param {string} query */
  async search(query) {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const nq = normalizeTicker(query);
    const { list } = await this.#instruments();
    /** @param {BdInstrument} i */
    const score = (i) => {
      const t = normalizeTicker(i.ticker);
      if (t === nq) return 0;
      if (t.startsWith(nq)) return 1;
      if (i.name.toLowerCase().startsWith(q)) return 2;
      return 3;
    };
    return list
      .filter((i) => normalizeTicker(i.ticker).includes(nq) || i.name.toLowerCase().includes(q))
      .sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name))
      .slice(0, SEARCH_LIMIT)
      .map((i) => ({ ticker: normalizeTicker(i.ticker), name: i.name }));
  }
}

/**
 * Maps one Börsdata report row to the provider-neutral Statement shape.
 * @param {any} r
 * @param {import('../../../src/data/types.js').Period} period
 * @param {Map<string, number>} ebitda
 * @returns {Record<string, unknown>}
 */
export function mapReport(r, period, ebitda) {
  const ocf = millions(r.cash_Flow_From_Operating_Activities);
  const fcf = millions(r.free_Cash_Flow);
  const netDebt = millions(r.net_Debt);
  const cash = millions(r.cash_And_Equivalents);
  return {
    period,
    fiscalYear: r.year,
    fiscalQuarter: period === 'annual' ? null : n(r.period),
    endDate: isoDate(r.report_End_Date),
    reportDate: isoDate(r.report_Date),
    revenue: millions(r.revenues) ?? millions(r.net_Sales),
    ebitda: ebitda.get(`${r.year}:${period === 'annual' ? FULL_YEAR_PERIOD : r.period}`) ?? null,
    ebit: millions(r.operating_Income),
    pretaxIncome: millions(r.profit_Before_Tax),
    netIncome: millions(r.profit_To_Equity_Holders),
    eps: n(r.earnings_Per_Share),
    dividendsPerShare: n(r.dividend),
    sharesOutstanding: millions(r.number_Of_Shares),
    // Börsdata reports net debt (interest-bearing debt incl. leases − cash), not gross debt.
    totalDebt: netDebt !== null && cash !== null ? netDebt + cash : null,
    cashAndEquivalents: cash,
    totalEquity: millions(r.total_Equity),
    totalAssets: millions(r.total_Assets),
    operatingCashFlow: ocf,
    freeCashFlow: fcf,
    // Capex as a negative outflow, implied by OCF − FCF.
    capex: ocf !== null && fcf !== null ? -(ocf - fcf) : null,
  };
}

/**
 * @param {BdInstrument} inst
 * @param {Array<{ d: string, c: number }>} pricesAsc
 * @returns {Quote}
 */
export function toQuote(inst, pricesAsc) {
  const last = pricesAsc[pricesAsc.length - 1];
  const prev = pricesAsc[pricesAsc.length - 2];
  const price = n(last?.c);
  const previousClose = n(prev?.c);
  const change = price !== null && previousClose !== null ? price - previousClose : null;
  return {
    ticker: normalizeTicker(inst.ticker),
    price,
    previousClose,
    change,
    changePercent: change !== null && previousClose ? change / previousClose : null,
    currency: inst.stockPriceCurrency ?? 'SEK',
    asOf: isoDate(last?.d),
  };
}
