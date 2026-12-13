// @ts-check
import { valueOf } from '../facts/factValue.js';
import { isFiniteNumber } from '../math/safe.js';
import { finite, median, percentileRank, stdDev } from '../math/stats.js';
import { valueTrapFlags } from '../signals/valueTraps.js';
import { resolveInstrument } from '../text/ticker.js';

/** @typedef {import('./types.js').FinancialSnapshot} FinancialSnapshot */
/** @typedef {import('./types.js').AnnualPoint} AnnualPoint */
/** @typedef {import('../metrics/Metric.js').Metric} Metric */
/** @typedef {import('../metrics/Metric.js').MetricResult} MetricResult */
/** @typedef {import('../metrics/MetricRegistry.js').MetricRegistry} MetricRegistry */
/** @typedef {import('../signals/SignalEngine.js').SignalEngine} SignalEngine */
/** @typedef {import('../signals/SignalEngine.js').Signal} Signal */
/** @typedef {import('../sectors/ProfileRegistry.js').ProfileRegistry} ProfileRegistry */
/** @typedef {import('../valuation/ValuationModel.js').ValuationModel} ValuationModel */
/** @typedef {import('../registry/Registry.js').Registry<ValuationModel>} ModelRegistry */

/**
 * The provider surface the service needs (implemented by @tf/providers).
 * @typedef {Object} ProviderLike
 * @property {(query: string, opts?: { market?: string, limit?: number }) => Promise<import('./types.js').InstrumentSummary[]>} searchInstruments
 * @property {(id: string) => Promise<any>} getInstrument
 * @property {(id: string, opts?: { asOf?: string }) => Promise<FinancialSnapshot>} getSnapshot
 * @property {(id: string, opts?: { years?: number }) => Promise<AnnualPoint[]>} getHistory
 * @property {(id: string, opts?: { limit?: number }) => Promise<string[]>} getPeers
 * @property {(filter?: { segment?: string, sector?: string, branch?: string }) => Promise<string[]>} listInstruments
 * @property {(entityId: string, conceptId: string, period: string) => Promise<any>} getFactProvenance
 */

/**
 * @typedef {Object} AnalysisConfig
 * @property {import('../signals/SignalEngine.js').SignalConfig} signals
 * @property {import('../signals/valueTraps.js').ValueTrapConfig} valueTraps
 * @property {{ defaultLimit: number, maxLimit: number }} peers
 */

const SCREEN_OPS = ['<', '<=', '>', '>=', 'between'];

/**
 * The single facade used by the proxy, MCP server and pipelines (spec §4.8).
 * Partial failures (a peer, one screened instrument) never fail the call.
 */
export class AnalysisService {
  /**
   * @param {{ provider: ProviderLike, registry: MetricRegistry, signals: SignalEngine, models: ModelRegistry,
   *           profiles: ProfileRegistry, clock: () => Date, config: AnalysisConfig }} deps
   */
  constructor({ provider, registry, signals, models, profiles, clock, config }) {
    this.provider = provider;
    this.registry = registry;
    this.signals = signals;
    this.models = models;
    this.profiles = profiles;
    this.clock = clock;
    this.config = config;
  }

  /** @param {string} query @param {{ market?: string, limit?: number }} [opts] */
  search(query, opts = {}) {
    return this.provider.searchInstruments(query, opts);
  }

  /**
   * Ticker, ISIN or name → one instrument, or candidates when ambiguous.
   * @param {string} input
   */
  async resolve(input) {
    const candidates = await this.provider.searchInstruments(input, { limit: 20 });
    return resolveInstrument(input, candidates);
  }

  /**
   * Snapshot, metrics with signals, summary, flags and profile.
   * @param {string} instrumentId
   * @param {{ metricIds?: string[], categories?: string[], detail?: 'brief'|'full' }} [opts]
   */
  async analyze(instrumentId, { metricIds, categories, detail = 'full' } = {}) {
    const snapshot = await this.provider.getSnapshot(instrumentId);
    const profile = this.profiles.resolve(snapshot.sector);
    /** @type {string[]} */
    const warnings = [...(snapshot.warnings ?? [])];

    const [history, peerSnapshots] = await Promise.all([
      this.#history(instrumentId, warnings),
      this.#peerSnapshots(instrumentId, undefined, warnings),
    ]);

    const results = this.registry.computeAll(snapshot);
    const peerResults = peerSnapshots.map((p) => this.registry.computeAll(p));
    const hidden = new Set(profile.hiddenMetrics());
    const primary = profile.primaryMetrics(this.registry).filter((id) => !hidden.has(id));
    const lessMeaningful = new Set(profile.lessMeaningfulMetrics());

    /** @type {Record<string, Signal|null>} */
    const signalsById = {};
    /** @type {Record<string, Array<number|null>>} */
    const historyById = {};
    for (const metric of this.registry.list()) {
      historyById[metric.id] = this.#historyValues(metric, snapshot, history).map((p) => p.value);
      // status 'none' (e.g. no dividend) is shown as "—" and carries no signal (spec §4.4)
      signalsById[metric.id] =
        results[metric.id].status === 'none'
          ? null
          : this.signals.evaluate(metric, results[metric.id].value, {
              peerValues: peerResults.map((r) => r[metric.id]?.value ?? null),
              historyValues: historyById[metric.id],
              sector: snapshot.sector,
            });
    }

    const visible = this.registry.list().filter((m) => {
      if (hidden.has(m.id)) return false;
      if (metricIds && !metricIds.includes(m.id)) return false;
      if (categories && !categories.includes(m.category)) return false;
      if (detail === 'brief' && !primary.includes(m.id)) return false;
      return true;
    });

    const metrics = visible.map((m) => ({
      ...m.describe(),
      ...results[m.id],
      signal: signalsById[m.id]?.signal ?? null,
      basis: signalsById[m.id]?.basis ?? null,
      explanation: signalsById[m.id]?.explanation ?? null,
      comparison: {
        peerPercentile: signalsById[m.id]?.peerPercentile ?? null,
        vsMedian: signalsById[m.id]?.vsMedian ?? null,
      },
      primary: primary.includes(m.id),
      lessMeaningful: lessMeaningful.has(m.id),
    }));

    const summary = { cheap: 0, fair: 0, expensive: 0, na: 0, counted: /** @type {string[]} */ ([]) };
    for (const id of primary) {
      const s = signalsById[id]?.signal;
      if (!s) continue;
      summary.counted.push(id);
      if (s === 'n/a') summary.na++;
      else summary[s]++;
    }

    const flagInput = Object.fromEntries(
      this.registry.list().map((m) => [m.id, { value: results[m.id].value, signal: signalsById[m.id] }]),
    );
    const flags = valueTrapFlags({
      snapshot,
      metrics: flagInput,
      peHistory: historyById.pe ?? [],
      epsHistory: history.map((p) => ({ fiscalYear: p.fiscalYear, eps: valueOf(p.facts.eps_basic) })),
      config: this.config.valueTraps,
    });

    return {
      instrument: header(snapshot),
      profile: {
        id: profile.id,
        caveat: profile.caveat(),
        primaryMetrics: primary,
        lessMeaningfulMetrics: [...lessMeaningful],
      },
      metrics,
      summary,
      flags,
      peers: { count: peerSnapshots.length, instrumentIds: peerSnapshots.map((p) => p.instrumentId) },
      warnings,
      generatedAt: this.clock().toISOString(),
    };
  }

  /**
   * Peer table: rows, peer medians, the stock's percentile per metric, missing peers.
   * @param {string} instrumentId
   * @param {{ peers?: string[], metricIds?: string[] }} [opts]
   */
  async comparePeers(instrumentId, { peers, metricIds } = {}) {
    const snapshot = await this.provider.getSnapshot(instrumentId);
    const profile = this.profiles.resolve(snapshot.sector);
    /** @type {string[]} */
    const warnings = [];
    /** @type {string[]} */
    const missingPeers = [];
    const peerSnapshots = await this.#peerSnapshots(instrumentId, peers, warnings, missingPeers);
    const hidden = new Set(profile.hiddenMetrics());
    const ids = (metricIds ?? profile.primaryMetrics(this.registry)).filter(
      (id) => !hidden.has(id) && this.registry.get(id)?.enabled,
    );

    const all = [snapshot, ...peerSnapshots];
    const rows = all.map((s) => {
      const r = this.registry.computeAll(s, ids);
      return {
        instrumentId: s.instrumentId,
        ticker: s.ticker,
        name: s.name,
        isSelected: s.instrumentId === instrumentId,
        values: Object.fromEntries(ids.map((id) => [id, r[id]?.value ?? null])),
      };
    });
    const peerRows = rows.filter((r) => !r.isSelected);
    const medians = Object.fromEntries(ids.map((id) => [id, median(peerRows.map((r) => r.values[id]))]));
    const percentiles = Object.fromEntries(
      ids.map((id) => {
        const v = rows[0].values[id];
        return [
          id,
          isFiniteNumber(v)
            ? percentileRank(
                rows.map((r) => r.values[id]),
                v,
              )
            : null,
        ];
      }),
    );
    return { instrumentId, metricIds: ids, rows, medians, percentiles, missingPeers, warnings };
  }

  /**
   * A multiple over time against its own median and ±1σ.
   * @param {string} instrumentId
   * @param {string} metricId
   * @param {{ years?: number }} [opts]
   */
  async metricHistory(instrumentId, metricId, { years = this.config.signals.historyYears } = {}) {
    const metric = this.#enabledMetric(metricId);
    const [snapshot, history] = await Promise.all([
      this.provider.getSnapshot(instrumentId),
      this.provider.getHistory(instrumentId, { years }),
    ]);
    const points = this.#historyValues(metric, snapshot, history);
    const values = finite(points.map((p) => p.value));
    const med = median(values);
    const current = metric.compute(snapshot).value;
    return {
      instrumentId,
      metricId,
      points,
      median: med,
      stdDev: stdDev(values),
      current,
      vsMedian: isFiniteNumber(current) && med !== null && med !== 0 ? (current - med) / Math.abs(med) : null,
    };
  }

  /**
   * @param {string} instrumentId
   * @param {string} modelId
   * @param {Record<string, number>} [params]
   */
  async valuate(instrumentId, modelId, params = {}) {
    const model = this.models.require(modelId);
    const [snapshot, history] = await Promise.all([
      this.provider.getSnapshot(instrumentId),
      this.provider.getHistory(instrumentId, { years: this.config.signals.historyYears }),
    ]);
    const ctx = { history };
    return {
      model: { id: model.id, label: model.label, description: model.description },
      price: snapshot.price,
      currency: snapshot.currency,
      params: model.params(snapshot, ctx),
      ...model.value(snapshot, params, ctx),
    };
  }

  /**
   * Filter a universe (or explicit instruments) by metric conditions.
   * @param {{ segment?: string, sector?: string, branch?: string } | string[]} universeOrIds
   * @param {Array<{ metricId: string, op: string, value: number | [number, number] }>} conditions
   * @param {{ match?: 'all'|'any' }} [opts]
   */
  async screen(universeOrIds, conditions, { match = 'all' } = {}) {
    for (const c of conditions) {
      this.#enabledMetric(c.metricId);
      if (!SCREEN_OPS.includes(c.op))
        throw new RangeError(`Unknown operator "${c.op}". Use one of ${SCREEN_OPS.join(', ')}`);
      if (c.op === 'between' && !(Array.isArray(c.value) && c.value.length === 2)) {
        throw new RangeError('"between" needs [min, max]');
      }
    }
    const ids = Array.isArray(universeOrIds)
      ? universeOrIds
      : await this.provider.listInstruments(universeOrIds);
    const metricIds = [...new Set(conditions.map((c) => c.metricId))];
    const settled = await Promise.allSettled(ids.map((id) => this.provider.getSnapshot(id)));

    /** @type {Array<{ instrumentId: string, ticker: string, values: Record<string, number|null> }>} */
    const matches = [];
    /** @type {Array<{ instrumentId: string, ticker: string, failed: object[] }>} */
    const rejected = [];
    /** @type {Array<{ instrumentId: string, message: string }>} */
    const errors = [];
    settled.forEach((r, idx) => {
      if (r.status === 'rejected') {
        errors.push({
          instrumentId: ids[idx],
          message: r.reason instanceof Error ? r.reason.message : String(r.reason),
        });
        return;
      }
      const s = r.value;
      const results = this.registry.computeAll(s, metricIds);
      const values = Object.fromEntries(metricIds.map((id) => [id, results[id]?.value ?? null]));
      const failed = conditions.filter((c) => !passes(values[c.metricId], c));
      const ok = match === 'all' ? failed.length === 0 : failed.length < conditions.length;
      if (ok) matches.push({ instrumentId: s.instrumentId, ticker: s.ticker, values });
      else rejected.push({ instrumentId: s.instrumentId, ticker: s.ticker, failed });
    });
    return { matches, rejected, errors };
  }

  /** @param {string} metricId */
  describeMetric(metricId) {
    return this.registry.require(metricId).describe();
  }

  /** @param {string} instrumentId @param {string} conceptId @param {string} period */
  async provenance(instrumentId, conceptId, period) {
    const instrument = await this.provider.getInstrument(instrumentId);
    return this.provider.getFactProvenance(instrument.entity.id, conceptId, period);
  }

  // ---------------------------------------------------------------- internals

  /** @param {string} id */
  #enabledMetric(id) {
    const metric = this.registry.require(id);
    if (!metric.enabled) throw new RangeError(`Metric "${id}" is disabled (no estimates source configured)`);
    return metric;
  }

  /** @param {string} instrumentId @param {string[]} warnings @returns {Promise<AnnualPoint[]>} */
  async #history(instrumentId, warnings) {
    try {
      return await this.provider.getHistory(instrumentId, { years: this.config.signals.historyYears });
    } catch (err) {
      warnings.push(`History unavailable: ${err instanceof Error ? err.message : String(err)}`);
      return [];
    }
  }

  /**
   * @param {string} instrumentId
   * @param {string[]|undefined} explicit
   * @param {string[]} warnings
   * @param {string[]} [missing]
   * @returns {Promise<FinancialSnapshot[]>}
   */
  async #peerSnapshots(instrumentId, explicit, warnings, missing = []) {
    let ids = explicit;
    if (!ids) {
      try {
        ids = await this.provider.getPeers(instrumentId, { limit: this.config.peers.defaultLimit });
      } catch (err) {
        warnings.push(`Peers unavailable: ${err instanceof Error ? err.message : String(err)}`);
        ids = [];
      }
    }
    const peerIds = ids.filter((id) => id !== instrumentId).slice(0, this.config.peers.maxLimit);
    const settled = await Promise.allSettled(peerIds.map((id) => this.provider.getSnapshot(id)));
    /** @type {FinancialSnapshot[]} */
    const out = [];
    settled.forEach((r, i) => {
      if (r.status === 'fulfilled') out.push(r.value);
      else {
        missing.push(peerIds[i]);
        warnings.push(`Peer ${peerIds[i]} could not be loaded and was left out.`);
      }
    });
    return out;
  }

  /**
   * @param {Metric} metric
   * @param {FinancialSnapshot} snapshot
   * @param {AnnualPoint[]} history
   * @returns {Array<{ fiscalYear: number, value: number|null, status: string }>}
   */
  #historyValues(metric, snapshot, history) {
    return [...history]
      .sort((a, b) => a.fiscalYear - b.fiscalYear)
      .map((point) => {
        const r = metric.compute(annualSnapshot(snapshot, point));
        return { fiscalYear: point.fiscalYear, value: r.status === 'ok' ? r.value : null, status: r.status };
      });
  }
}

/**
 * A pseudo-snapshot for one fiscal year: the year's average close over its FY figures.
 * @param {FinancialSnapshot} snapshot
 * @param {AnnualPoint} point
 * @returns {FinancialSnapshot}
 */
export function annualSnapshot(snapshot, point) {
  const shares = valueOf(point.facts.shares_outstanding);
  const price = isFiniteNumber(point.avgPrice) ? point.avgPrice : null;
  return {
    ...snapshot,
    price,
    priceDate: point.periodEnd,
    marketCap: price !== null && shares !== null ? price * shares : null,
    r12: point.facts,
    latest: point.facts,
    derived: point.derived,
    r12YearAgo: undefined,
  };
}

/** @param {FinancialSnapshot} s */
function header(s) {
  return {
    instrumentId: s.instrumentId,
    entityId: s.entityId,
    ticker: s.ticker,
    name: s.name,
    isin: s.isin,
    segment: s.segment,
    currency: s.currency,
    price: s.price,
    previousClose: s.previousClose,
    priceDate: s.priceDate,
    marketCap: s.marketCap,
    sector: s.sector,
    shareClasses: s.shareClasses,
    fundamentalsAsOf: s.fundamentalsAsOf,
    dataNote: s.dataNote ?? null,
  };
}

/**
 * @param {number|null} v
 * @param {{ op: string, value: number | [number, number] }} c
 */
function passes(v, c) {
  if (!isFiniteNumber(v)) return false;
  const x = /** @type {number} */ (c.value);
  switch (c.op) {
    case '<':
      return v < x;
    case '<=':
      return v <= x;
    case '>':
      return v > x;
    case '>=':
      return v >= x;
    default: {
      const [lo, hi] = /** @type {[number, number]} */ (c.value);
      return v >= lo && v <= hi;
    }
  }
}
