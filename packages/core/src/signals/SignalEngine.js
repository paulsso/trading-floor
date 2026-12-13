// @ts-check
import { isFiniteNumber } from '../math/safe.js';
import { finite, median, percentileRank } from '../math/stats.js';

/** @typedef {import('../metrics/Metric.js').Metric} Metric */
/** @typedef {import('../analysis/types.js').SectorRef} SectorRef */
/** @typedef {'cheap'|'fair'|'expensive'|'n/a'} SignalValue */
/** @typedef {'peers'|'history'|'sector_bands'|'default_bands'|null} SignalBasis */

/**
 * @typedef {Object} Signal
 * @property {SignalValue} signal
 * @property {SignalBasis} basis
 * @property {string} explanation        e.g. "Cheap vs peers (18th percentile)"
 * @property {number|null} peerPercentile
 * @property {number|null} vsMedian      (current − median) ÷ median
 */

/**
 * @typedef {Object} SignalConfig
 * @property {number} peerMinCount
 * @property {number} peerCheapPercentile
 * @property {number} peerExpensivePercentile
 * @property {number} historyMinYears
 * @property {number} historyYears
 * @property {number} historyBand
 */

/** @typedef {{ cheap: number, expensive: number }} Band */
/** @typedef {{ default: Record<string, Band>, sectors?: Record<string, Record<string, Band>> }} Thresholds */
/** @typedef {Record<string, Record<string, { p30: number, p70: number }>>} CalibratedBands */

/**
 * cheap | fair | expensive | n/a for valuation metrics (spec §4.7), trying
 * peers, then own history, then sector bands, then default bands.
 */
export class SignalEngine {
  /**
   * @param {{ config: SignalConfig, thresholds: Thresholds, calibratedBands?: CalibratedBands }} options
   */
  constructor({ config, thresholds, calibratedBands = {} }) {
    this.config = config;
    this.thresholds = thresholds;
    this.calibratedBands = calibratedBands;
  }

  /**
   * @param {Metric} metric
   * @param {number|null} value
   * @param {{ peerValues?: Array<number|null>, historyValues?: Array<number|null>, sector?: SectorRef }} context
   *   peerValues exclude the stock itself; historyValues are the most recent annual values, oldest first
   * @returns {Signal|null} null for metrics that aren't valuation metrics
   */
  evaluate(metric, value, { peerValues = [], historyValues = [], sector } = {}) {
    if (!metric.isValuation) return null;
    const higherIsCheaper = metric.direction === 'higherIsCheaper';
    if (!isFiniteNumber(value)) return result('n/a', null, 'Not available', null, null);

    const peers = finite(peerValues);
    if (peers.length >= this.config.peerMinCount) {
      const pct = /** @type {number} */ (percentileRank([...peers, value], value));
      const { peerCheapPercentile: lo, peerExpensivePercentile: hi } = this.config;
      const low = pct <= lo;
      const high = pct >= hi;
      const signal = low
        ? higherIsCheaper
          ? 'expensive'
          : 'cheap'
        : high
          ? higherIsCheaper
            ? 'cheap'
            : 'expensive'
          : 'fair';
      return result(
        signal,
        'peers',
        `${cap(signal)} vs peers (${ordinal(Math.round(pct))} percentile)`,
        pct,
        null,
      );
    }

    const history = finite(historyValues).slice(-this.config.historyYears);
    const med = median(history);
    if (history.length >= this.config.historyMinYears && med !== null && med > 0) {
      const vs = (value - med) / med;
      const band = this.config.historyBand;
      const below = vs < -band;
      const above = vs > band;
      const signal = below
        ? higherIsCheaper
          ? 'expensive'
          : 'cheap'
        : above
          ? higherIsCheaper
            ? 'cheap'
            : 'expensive'
          : 'fair';
      const pct = `${vs >= 0 ? '+' : '−'}${Math.round(Math.abs(vs) * 100)}%`;
      return result(signal, 'history', `${cap(signal)} vs ${history.length}y median (${pct})`, null, vs);
    }

    const bands = this.bandsFor(metric, sector);
    if (bands) {
      const { band, basis } = bands;
      const cheap = higherIsCheaper ? value > band.cheap : value < band.cheap;
      const expensive = higherIsCheaper ? value < band.expensive : value > band.expensive;
      const signal = cheap ? 'cheap' : expensive ? 'expensive' : 'fair';
      const label = basis === 'sector_bands' ? 'sector bands' : 'default bands';
      return result(signal, basis, `${cap(signal)} vs ${label}`, null, null);
    }

    return result('n/a', null, 'No comparison basis', null, null);
  }

  /**
   * Calibrated sector percentiles first, then configured sector bands, then defaults.
   * @param {Metric} metric
   * @param {SectorRef} [sector]
   * @returns {{ band: Band, basis: 'sector_bands'|'default_bands' } | null}
   */
  bandsFor(metric, sector) {
    const higherIsCheaper = metric.direction === 'higherIsCheaper';
    const calibrated = sector ? this.calibratedBands[sector.sectorId]?.[metric.id] : undefined;
    if (calibrated) {
      const band = higherIsCheaper
        ? { cheap: calibrated.p70, expensive: calibrated.p30 }
        : { cheap: calibrated.p30, expensive: calibrated.p70 };
      return { band, basis: 'sector_bands' };
    }
    const configured = sector ? this.thresholds.sectors?.[sector.sectorId]?.[metric.id] : undefined;
    if (configured) return { band: configured, basis: 'sector_bands' };
    const fallback = this.thresholds.default?.[metric.id];
    return fallback ? { band: fallback, basis: 'default_bands' } : null;
  }
}

/**
 * @param {SignalValue} signal @param {SignalBasis} basis @param {string} explanation
 * @param {number|null} peerPercentile @param {number|null} vsMedian
 * @returns {Signal}
 */
function result(signal, basis, explanation, peerPercentile, vsMedian) {
  return { signal, basis, explanation, peerPercentile, vsMedian };
}

/** @param {string} s */
function cap(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** @param {number} n e.g. 18 → "18th" */
export function ordinal(n) {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  return `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th'}`;
}
