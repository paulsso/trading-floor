// @ts-check
import { Registry } from '../registry/Registry.js';
import { Metric } from './Metric.js';
import { PE } from './catalogue/PE.js';
import { EarningsYield } from './catalogue/EarningsYield.js';
import { ForwardPE } from './catalogue/ForwardPE.js';
import { PEG } from './catalogue/PEG.js';
import { EvEbitda } from './catalogue/EvEbitda.js';
import { EvEbit } from './catalogue/EvEbit.js';
import { EvSales } from './catalogue/EvSales.js';
import { PS } from './catalogue/PS.js';
import { PB } from './catalogue/PB.js';
import { PFcf } from './catalogue/PFcf.js';
import { FcfYield } from './catalogue/FcfYield.js';
import { DividendYield } from './catalogue/DividendYield.js';
import { ROE } from './catalogue/ROE.js';
import { ROIC } from './catalogue/ROIC.js';
import { DebtToEquity } from './catalogue/DebtToEquity.js';
import { NetDebtToEquity } from './catalogue/NetDebtToEquity.js';
import { NetDebtToEbitda } from './catalogue/NetDebtToEbitda.js';
import { NetMargin } from './catalogue/NetMargin.js';
import { PNav } from './catalogue/PNav.js';
import { NavDiscount } from './catalogue/NavDiscount.js';
import { PPme } from './catalogue/PPme.js';

/** @typedef {import('./Metric.js').MetricResult} MetricResult */
/** @typedef {import('./Metric.js').MetricCategory} MetricCategory */

/**
 * Holds every metric; the UI, API and MCP iterate it (spec §4.3). Disabled
 * metrics stay registered but are left out of list() and computeAll().
 * @extends {Registry<Metric>}
 */
export class MetricRegistry extends Registry {
  constructor() {
    super('metric');
  }

  /** @param {Metric} metric */
  register(metric) {
    if (!(metric instanceof Metric)) throw new TypeError('MetricRegistry accepts Metric instances only');
    return super.register(metric);
  }

  /** @param {{ includeDisabled?: boolean }} [options] @returns {Metric[]} */
  list({ includeDisabled = false } = {}) {
    return super.list().filter((m) => includeDisabled || m.enabled);
  }

  /** @param {MetricCategory} category */
  byCategory(category) {
    return this.list().filter((m) => m.category === category);
  }

  /**
   * One result per enabled metric, in registry order. Never throws: a failing
   * metric yields an N/A result naming the error.
   * @param {import('../analysis/types.js').FinancialSnapshot} snapshot
   * @param {string[]} [ids] limit to these metric ids
   * @returns {Record<string, MetricResult>}
   */
  computeAll(snapshot, ids) {
    /** @type {Record<string, MetricResult>} */
    const out = {};
    for (const metric of this.list()) {
      if (ids && !ids.includes(metric.id)) continue;
      try {
        out[metric.id] = metric.compute(snapshot);
      } catch (err) {
        out[metric.id] = {
          value: null,
          inputs: {},
          warnings: [`calculation failed: ${err instanceof Error ? err.message : String(err)}`],
          status: 'na',
        };
      }
    }
    return out;
  }
}

/** The full catalogue from spec §4.4, in display order. */
export function createDefaultMetricRegistry() {
  const registry = new MetricRegistry();
  for (const MetricClass of [
    PE,
    EarningsYield,
    ForwardPE,
    PEG,
    EvEbitda,
    EvEbit,
    EvSales,
    PS,
    PB,
    PFcf,
    FcfYield,
    DividendYield,
    ROE,
    ROIC,
    DebtToEquity,
    NetDebtToEquity,
    NetDebtToEbitda,
    NetMargin,
    PNav,
    NavDiscount,
    PPme,
  ]) {
    registry.register(new MetricClass());
  }
  return registry;
}
