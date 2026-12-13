// @ts-check
import { clamp, isFiniteNumber } from '../math/safe.js';
import { cagr } from '../math/stats.js';
import { valueOf } from '../facts/factValue.js';
import { ValuationModel, marginOfSafety } from './ValuationModel.js';

/** @typedef {import('./ValuationModel.js').ParamSpec} ParamSpec */
/** @typedef {import('../analysis/types.js').FinancialSnapshot} FinancialSnapshot */
/** @typedef {import('../analysis/types.js').AnnualPoint} AnnualPoint */

/**
 * @typedef {Object} DcfDefaults
 * @property {{ default: number, min: number, max: number }} years
 * @property {{ default: number, min: number, max: number, step: number }} discountRate
 * @property {{ default: number, min: number, max: number, step: number }} terminalGrowth
 * @property {{ min: number, max: number, step: number, fallback: number, lookbackYears: number }} growth
 * @property {{ discountRateStep: number, terminalGrowthStep: number }} sensitivity
 */

/**
 * Two-stage DCF (spec §4.5): Σ FCFₜ/(1+r)ᵗ for t = 1..N plus TV/(1+r)ᴺ with
 * TV = FCF_N·(1+g)/(r−g); equity = PV − net debt; ÷ shares.
 */
export class DcfModel extends ValuationModel {
  id = 'dcf';
  label = 'Discounted cash flow (2-stage)';
  description =
    'Projects free cash flow for N years at a stage-1 growth rate, adds a terminal value, discounts at r and subtracts net debt.';

  /** @param {DcfDefaults} defaults from config/domain.json */
  constructor(defaults) {
    super();
    this.defaults = defaults;
  }

  /**
   * Stage-1 default: revenue CAGR over the lookback window, clamped.
   * @param {AnnualPoint[]} [history]
   * @returns {{ growth: number, fromHistory: boolean }}
   */
  defaultGrowth(history = []) {
    const g = this.defaults.growth;
    const points = history
      .filter((p) => valueOf(p.facts.revenue) !== null)
      .sort((a, b) => a.fiscalYear - b.fiscalYear)
      .slice(-(g.lookbackYears + 1));
    if (points.length >= 2) {
      const first = points[0];
      const last = points[points.length - 1];
      const rate = cagr(
        valueOf(first.facts.revenue),
        valueOf(last.facts.revenue),
        last.fiscalYear - first.fiscalYear,
      );
      if (rate !== null) return { growth: clamp(rate, g.min, g.max), fromHistory: true };
    }
    return { growth: g.fallback, fromHistory: false };
  }

  /**
   * @param {FinancialSnapshot} [_snapshot]
   * @param {import('./ValuationModel.js').ValuationContext} [ctx]
   * @returns {ParamSpec[]}
   */
  params(_snapshot, ctx = {}) {
    const d = this.defaults;
    return [
      {
        id: 'n',
        label: 'Years in stage 1',
        min: d.years.min,
        max: d.years.max,
        step: 1,
        default: d.years.default,
        unit: 'years',
      },
      {
        id: 'growth',
        label: 'Stage-1 growth',
        min: d.growth.min,
        max: d.growth.max,
        step: d.growth.step,
        default: round(this.defaultGrowth(ctx.history).growth),
        unit: 'percent',
      },
      { id: 'r', label: 'Discount rate', ...pick(d.discountRate), unit: 'percent' },
      { id: 'g', label: 'Terminal growth', ...pick(d.terminalGrowth), unit: 'percent' },
    ];
  }

  /**
   * @param {FinancialSnapshot} snapshot
   * @param {Record<string, number>} [params]
   * @param {import('./ValuationModel.js').ValuationContext} [ctx]
   */
  value(snapshot, params = {}, ctx = {}) {
    const { values, warnings } = this.resolveParams(this.params(snapshot, ctx), params);
    if (params.growth === undefined && !this.defaultGrowth(ctx.history).fromHistory) {
      warnings.push(`No revenue history; stage-1 growth defaults to ${this.defaults.growth.fallback}.`);
    }
    const fcf0 = valueOf(snapshot.derived?.fcf);
    const netDebt = valueOf(snapshot.derived?.net_debt);
    const shares = valueOf(snapshot.latest?.shares_outstanding);
    const empty = { intrinsicValuePerShare: null, marginOfSafety: null, paramsUsed: values };

    if (fcf0 === null || fcf0 <= 0)
      return { ...empty, warnings: [...warnings, 'free cash flow must be positive'] };
    if (values.r <= values.g) {
      return { ...empty, warnings: [...warnings, 'discount rate must exceed terminal growth'] };
    }
    if (netDebt === null || shares === null || shares <= 0) {
      return { ...empty, warnings: [...warnings, 'missing net debt or shares outstanding'] };
    }

    const p = /** @type {{ n: number, growth: number, r: number, g: number }} */ (values);
    const base = dcfPerShare({ fcf0, netDebt, shares, ...p });
    const sensitivity = this.sensitivityGrid({ fcf0, netDebt, shares, ...p });
    const intrinsic = base.perShare > 0 ? base.perShare : null;
    if (intrinsic === null) warnings.push('net debt exceeds the discounted cash flows');
    return {
      intrinsicValuePerShare: intrinsic,
      marginOfSafety: marginOfSafety(intrinsic, snapshot.price),
      paramsUsed: values,
      breakdown: base.breakdown,
      sensitivity,
      warnings,
    };
  }

  /**
   * 3×3 grid: rows r − step, r, r + step; columns g − step, g, g + step.
   * The centre cell equals the base result; cells with r ≤ g are null.
   * @param {{ fcf0: number, netDebt: number, shares: number, n: number, growth: number, r: number, g: number }} input
   * @returns {Array<Array<number|null>>}
   */
  sensitivityGrid(input) {
    const { discountRateStep, terminalGrowthStep } = this.defaults.sensitivity;
    return [-1, 0, 1].map((dr) =>
      [-1, 0, 1].map((dg) => {
        const r = input.r + dr * discountRateStep;
        const g = input.g + dg * terminalGrowthStep;
        if (r <= g) return null;
        const v = dcfPerShare({ ...input, r, g }).perShare;
        return v > 0 ? v : null;
      }),
    );
  }
}

/**
 * @param {{ fcf0: number, netDebt: number, shares: number, n: number, growth: number, r: number, g: number }} p
 */
export function dcfPerShare({ fcf0, netDebt, shares, n, growth, r, g }) {
  const years = Math.round(n);
  /** @type {number[]} */
  const cashFlows = [];
  let pvCashFlows = 0;
  for (let t = 1; t <= years; t++) {
    const cf = fcf0 * Math.pow(1 + growth, t);
    cashFlows.push(cf);
    pvCashFlows += cf / Math.pow(1 + r, t);
  }
  const fcfN = cashFlows[cashFlows.length - 1];
  const terminalValue = (fcfN * (1 + g)) / (r - g);
  const pvTerminal = terminalValue / Math.pow(1 + r, years);
  const enterpriseValue = pvCashFlows + pvTerminal;
  const equityValue = enterpriseValue - netDebt;
  return {
    perShare: equityValue / shares,
    breakdown: {
      cashFlows,
      pvCashFlows,
      terminalValue,
      pvTerminal,
      enterpriseValue,
      netDebt,
      equityValue,
      shares,
    },
  };
}

/** @param {{ default: number, min: number, max: number, step: number }} s */
function pick(s) {
  return { min: s.min, max: s.max, step: s.step, default: s.default };
}

/** @param {number} x */
function round(x) {
  return isFiniteNumber(x) ? Math.round(x * 10000) / 10000 : x;
}
