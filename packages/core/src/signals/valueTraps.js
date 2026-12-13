// @ts-check
import { valueOf } from '../facts/factValue.js';
import { isFiniteNumber } from '../math/safe.js';
import { finite, percentileRank } from '../math/stats.js';

/**
 * @typedef {Object} ValueTrapConfig
 * @property {number} lowRoe
 * @property {number} highDebtEquity
 * @property {number} cyclicalBottomPercentile
 * @property {string[]} cyclicalSectors
 * @property {string[]} leverageExemptSectors
 * @property {string[]} leverageExemptBranches
 */

/** @typedef {{ id: 'low-roe'|'leverage'|'falling-eps'|'peak-cycle', message: string, metricIds: string[] }} ValueTrapFlag */

/**
 * Value-trap flags (spec §4.7). "Low P/E" means the P/E signal is cheap.
 *
 * @param {Object} input
 * @param {import('../analysis/types.js').FinancialSnapshot} input.snapshot
 * @param {Record<string, { value: number|null, signal?: { signal: string }|null }>} input.metrics
 * @param {Array<number|null>} input.peHistory  annual P/E values, oldest first
 * @param {Array<{ fiscalYear: number, eps: number|null }>} [input.epsHistory]
 * @param {ValueTrapConfig} input.config
 * @returns {ValueTrapFlag[]}
 */
export function valueTrapFlags({ snapshot, metrics, peHistory, epsHistory = [], config }) {
  /** @type {ValueTrapFlag[]} */
  const flags = [];
  const pe = metrics.pe;
  const lowPe = pe?.signal?.signal === 'cheap';
  const { sectorId, branchId } = snapshot.sector;

  if (lowPe) {
    const roe = metrics.roe?.value;
    if (isFiniteNumber(roe) && roe < config.lowRoe) {
      flags.push({
        id: 'low-roe',
        message: `Low P/E with ROE below ${Math.round(config.lowRoe * 100)}%: earnings may be low quality`,
        metricIds: ['pe', 'roe'],
      });
    }

    const exempt =
      config.leverageExemptSectors.includes(sectorId) ||
      config.leverageExemptBranches.includes(/** @type {string} */ (branchId));
    const de = metrics.debt_equity?.value;
    if (!exempt && isFiniteNumber(de) && de > config.highDebtEquity) {
      flags.push({
        id: 'leverage',
        message: `Low P/E with Debt/Equity above ${config.highDebtEquity}: the discount may reflect balance-sheet risk`,
        metricIds: ['pe', 'debt_equity'],
      });
    }

    if (epsFalling(snapshot, epsHistory)) {
      flags.push({
        id: 'falling-eps',
        message: 'Low P/E while R12 EPS is falling year over year',
        metricIds: ['pe'],
      });
    }
  }

  const cyclical =
    config.cyclicalSectors.includes(sectorId) ||
    config.cyclicalSectors.includes(/** @type {string} */ (branchId));
  const history = finite(peHistory);
  if (cyclical && isFiniteNumber(pe?.value) && history.length >= 3) {
    const pct = percentileRank([...history, pe.value], pe.value);
    if (pct !== null && pct <= config.cyclicalBottomPercentile) {
      flags.push({
        id: 'peak-cycle',
        message: 'P/E may be depressed by peak-cycle earnings',
        metricIds: ['pe'],
      });
    }
  }
  return flags;
}

/**
 * R12 EPS vs one year earlier; falls back to the last two fiscal years.
 * @param {import('../analysis/types.js').FinancialSnapshot} snapshot
 * @param {Array<{ fiscalYear: number, eps: number|null }>} epsHistory
 */
function epsFalling(snapshot, epsHistory) {
  const now = valueOf(snapshot.r12?.eps_basic);
  const yearAgo = valueOf(snapshot.r12YearAgo?.eps_basic);
  if (now !== null && yearAgo !== null) return now < yearAgo;
  const years = epsHistory.filter((p) => isFiniteNumber(p.eps)).sort((a, b) => a.fiscalYear - b.fiscalYear);
  if (years.length < 2) return false;
  return (
    /** @type {number} */ (years[years.length - 1].eps) < /** @type {number} */ (years[years.length - 2].eps)
  );
}
