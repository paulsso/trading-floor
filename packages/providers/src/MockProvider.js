// @ts-check
import { deriveConcepts, fact, rankFuzzy, isValidIsin, UnknownInstrumentError } from '@tf/core';
import { DataProvider } from './DataProvider.js';
import { FIXTURES } from './fixtures/index.js';

/** @typedef {import('@tf/core/src/analysis/types.js').FinancialSnapshot} FinancialSnapshot */
/** @typedef {import('@tf/core/src/analysis/types.js').AnnualPoint} AnnualPoint */
/** @typedef {import('@tf/core/src/analysis/types.js').InstrumentSummary} InstrumentSummary */
/** @typedef {import('@tf/core/src/facts/factValue.js').FactValue} FactValue */

/**
 * @typedef {Object} FixtureInstrument
 * @property {string} id
 * @property {string} ticker
 * @property {string|null} isin
 * @property {string|null} shareClass
 * @property {string} currency
 * @property {string} type
 * @property {string} segment
 * @property {number|null} price
 * @property {number|null} previousClose
 * @property {string} priceDate
 * @property {number|null} shares
 * @property {number|null} votesPerShare
 * @property {Record<string, number>} avgPrices
 */

/**
 * @typedef {Object} FixtureYear
 * @property {number} fiscalYear
 * @property {string} periodEnd
 * @property {string|null} publishedAt
 * @property {Record<string, number>} flows
 * @property {Record<string, number>} instants
 * @property {{ method: string, label: string, url: string|null, filing: string|null }} source
 */

/**
 * @typedef {Object} Fixture
 * @property {string} _note
 * @property {{ id: string, lei: string|null, name: string, country: string, sectorId: string, branchId: string }} entity
 * @property {FixtureInstrument[]} instruments
 * @property {FixtureYear[]} years
 * @property {Record<string, string[]>} elements
 * @property {string[]} peers
 * @property {{ nextReport: string|null, nextExDividend: string|null }|null} calendar
 * @property {{ insider: any[], shorts: any[], shareCounts: any[] }|null} holdings
 * @property {string} dataNote
 * @property {string[]} warnings
 * @property {string[]} notes
 */

/** Confidence by extraction method (spec §3.7). */
const CONFIDENCE = { xbrl: 0.99, mock: 1 };
const APPROX_MCAP = 'approximate market cap: share classes priced alike';

/**
 * Serves fixtures (spec §4.1): the default in dev, tests and CI. Derived
 * concepts are computed with the same core rules the datastore will use.
 */
export class MockProvider extends DataProvider {
  /**
   * @param {{ fixtures?: Fixture[], deriveOptions: import('@tf/core/src/facts/derive.js').DeriveOptions }} options
   */
  constructor({ fixtures = FIXTURES, deriveOptions }) {
    super();
    this.fixtures = fixtures;
    this.deriveOptions = deriveOptions;
    /** @type {Map<string, { fixture: Fixture, instrument: FixtureInstrument }>} */
    this.byInstrument = new Map();
    for (const fixture of fixtures) {
      for (const instrument of fixture.instruments)
        this.byInstrument.set(instrument.id, { fixture, instrument });
    }
  }

  /** @param {string} instrumentId */
  #lookup(instrumentId) {
    const hit = this.byInstrument.get(instrumentId);
    if (!hit) throw new UnknownInstrumentError(instrumentId);
    return hit;
  }

  /** @param {string} entityId */
  #fixtureByEntity(entityId) {
    const fixture = this.fixtures.find((f) => f.entity.id === entityId);
    if (!fixture) throw new UnknownInstrumentError(entityId);
    return fixture;
  }

  /** @returns {InstrumentSummary[]} */
  #summaries() {
    return [...this.byInstrument.values()].map(({ fixture, instrument }) => summary(fixture, instrument));
  }

  /**
   * @param {Fixture} fixture
   * @param {FixtureYear} year
   * @param {Record<string, number>} values
   * @returns {Record<string, FactValue>}
   */
  #facts(fixture, year, values) {
    const method = year.source.method;
    const confidence = CONFIDENCE[/** @type {'xbrl'|'mock'} */ (method)] ?? 1;
    return Object.fromEntries(
      Object.entries(values).map(([concept, v]) => [
        concept,
        fact(v, [factId(fixture.entity.id, concept, year.fiscalYear)], method, confidence),
      ]),
    );
  }

  /** @param {string} query @param {{ limit?: number }} [opts] */
  async searchInstruments(query, { limit = 10 } = {}) {
    const all = this.#summaries();
    const q = String(query ?? '').trim();
    if (!q) return [];
    const isin = q.toUpperCase();
    if (isValidIsin(isin)) return all.filter((s) => s.isin === isin).slice(0, limit);
    return /** @type {InstrumentSummary[]} */ (rankFuzzy(q, all)).slice(0, limit);
  }

  /** @param {string} instrumentId */
  async getInstrument(instrumentId) {
    const { fixture, instrument } = this.#lookup(instrumentId);
    return {
      instrument: summary(fixture, instrument),
      entity: fixture.entity,
      shareClasses: fixture.instruments.map((i) => summary(fixture, i)),
      calendar: fixture.calendar ?? { nextReport: null, nextExDividend: null },
    };
  }

  /** @param {string} instrumentId @returns {Promise<FinancialSnapshot>} */
  async getSnapshot(instrumentId) {
    const { fixture, instrument } = this.#lookup(instrumentId);
    const years = [...fixture.years].sort((a, b) => a.fiscalYear - b.fiscalYear);
    const last = years[years.length - 1];
    const prev = years[years.length - 2];
    const r12 = this.#facts(fixture, last, last.flows);
    const latest = this.#facts(fixture, last, last.instants);
    const { derived, warnings: deriveWarnings } = deriveConcepts(
      { flows: r12, instants: latest },
      this.deriveOptions,
    );
    const warnings = [...fixture.warnings, ...deriveWarnings];

    const totalShares = latest.shares_outstanding?.value ?? null;
    const classes = fixture.instruments;
    let marketCap = null;
    if (classes.length > 1 && classes.every((c) => c.shares !== null && c.price !== null)) {
      marketCap = classes.reduce(
        (acc, c) => acc + /** @type {number} */ (c.price) * /** @type {number} */ (c.shares),
        0,
      );
    } else if (instrument.price !== null && totalShares !== null) {
      marketCap = instrument.price * totalShares;
      if (classes.length > 1) warnings.push(APPROX_MCAP);
    }

    return {
      instrumentId: instrument.id,
      entityId: fixture.entity.id,
      ticker: instrument.ticker,
      name: fixture.entity.name,
      isin: instrument.isin,
      segment: instrument.segment,
      currency: instrument.currency,
      priceDate: instrument.priceDate,
      price: instrument.price,
      previousClose: instrument.previousClose,
      marketCap,
      shareClasses: classes.map((c) => ({
        instrumentId: c.id,
        ticker: c.ticker,
        shareClass: c.shareClass,
        price: c.price,
        shares: c.shares,
        votesPerShare: c.votesPerShare,
      })),
      sector: { sectorId: fixture.entity.sectorId, branchId: fixture.entity.branchId, profileId: null },
      r12,
      latest,
      derived,
      r12YearAgo: prev ? this.#facts(fixture, prev, prev.flows) : undefined,
      fundamentalsAsOf: {
        periodEnd: last.periodEnd,
        publishedAt: last.publishedAt,
        label: `FY${last.fiscalYear}`,
      },
      dataNote: fixture.dataNote,
      warnings,
    };
  }

  /** @param {string} instrumentId @param {{ years?: number }} [opts] @returns {Promise<AnnualPoint[]>} */
  async getHistory(instrumentId, { years = 10 } = {}) {
    const { fixture, instrument } = this.#lookup(instrumentId);
    return [...fixture.years]
      .sort((a, b) => a.fiscalYear - b.fiscalYear)
      .slice(-years)
      .map((y) => {
        const flows = this.#facts(fixture, y, y.flows);
        const instants = this.#facts(fixture, y, y.instants);
        const { derived } = deriveConcepts({ flows, instants }, this.deriveOptions);
        return {
          fiscalYear: y.fiscalYear,
          periodEnd: y.periodEnd,
          avgPrice: instrument.avgPrices?.[String(y.fiscalYear)] ?? null,
          facts: { ...flows, ...instants },
          derived,
        };
      });
  }

  /**
   * Coarse series for mock mode: one point per year at its average close,
   * plus the last close. Real daily prices arrive with the datastore.
   * @param {string} instrumentId @param {{ from?: string, to?: string }} [opts]
   */
  async getPriceHistory(instrumentId, { from, to } = {}) {
    const { instrument } = this.#lookup(instrumentId);
    const points = Object.entries(instrument.avgPrices ?? {})
      .map(([year, close]) => ({ date: `${year}-06-30`, close }))
      .concat(instrument.price !== null ? [{ date: instrument.priceDate, close: instrument.price }] : [])
      .sort((a, b) => a.date.localeCompare(b.date));
    return points.filter((p) => (!from || p.date >= from) && (!to || p.date <= to));
  }

  /** @param {string} instrumentId @param {{ limit?: number }} [opts] */
  async getPeers(instrumentId, { limit = 15 } = {}) {
    const { fixture } = this.#lookup(instrumentId);
    return fixture.peers.filter((id) => this.byInstrument.has(id) && id !== instrumentId).slice(0, limit);
  }

  /** @param {string} instrumentId */
  async getCalendar(instrumentId) {
    return this.#lookup(instrumentId).fixture.calendar ?? { nextReport: null, nextExDividend: null };
  }

  /** @param {string} entityId */
  async getHoldings(entityId) {
    return this.#fixtureByEntity(entityId).holdings ?? { insider: [], shorts: [], shareCounts: [] };
  }

  /**
   * @param {string} entityId
   * @param {string} conceptId
   * @param {string} period  e.g. 'FY2025'
   */
  async getFactProvenance(entityId, conceptId, period) {
    const fixture = this.#fixtureByEntity(entityId);
    const fy = Number(String(period).replace(/^FY/i, ''));
    const year = fixture.years.find((y) => y.fiscalYear === fy);
    if (!year) return [];
    const value = year.flows[conceptId] ?? year.instants[conceptId];
    if (value === undefined) return [];
    return [
      {
        factId: factId(entityId, conceptId, fy),
        concept: conceptId,
        period: `FY${fy}`,
        periodEnd: year.periodEnd,
        value,
        currency: fixture.instruments[0].currency,
        method: year.source.method,
        confidence: CONFIDENCE[/** @type {'xbrl'|'mock'} */ (year.source.method)] ?? 1,
        status: 'accepted',
        source: {
          label: year.source.label,
          url: year.source.url,
          filing: year.source.filing,
          elements: fixture.elements?.[conceptId] ?? [],
        },
        notes: fixture.notes,
      },
    ];
  }

  /** @param {{ segment?: string, sector?: string, branch?: string }} [filter] */
  async listInstruments({ segment, sector, branch } = {}) {
    return [...this.byInstrument.values()]
      .filter(({ fixture, instrument }) => {
        if (instrument.type !== 'share') return false;
        if (segment && instrument.segment !== segment) return false;
        if (sector && fixture.entity.sectorId !== sector) return false;
        if (branch && fixture.entity.branchId !== branch) return false;
        return true;
      })
      .map(({ instrument }) => instrument.id);
  }
}

/** @param {string} entityId @param {string} concept @param {number} fy */
function factId(entityId, concept, fy) {
  return `${entityId}:${concept}:FY${fy}`;
}

/**
 * @param {Fixture} fixture
 * @param {FixtureInstrument} instrument
 * @returns {InstrumentSummary}
 */
function summary(fixture, instrument) {
  return {
    instrumentId: instrument.id,
    ticker: instrument.ticker,
    name: fixture.entity.name,
    isin: instrument.isin,
    segment: instrument.segment,
    sector: fixture.entity.sectorId,
    shareClass: instrument.shareClass,
    currency: instrument.currency,
  };
}
