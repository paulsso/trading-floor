// @ts-check
/**
 * Builds the single FinancialSnapshot shape (SPEC §4.2) the domain layer
 * consumes. Missing inputs become `null`, never 0, and data-quality problems
 * are reported as human-readable warnings rather than thrown.
 */

/** @typedef {import('./types.js').Quote} Quote */
/** @typedef {import('./types.js').CompanyProfile} CompanyProfile */
/** @typedef {import('./types.js').Statement} Statement */
/** @typedef {import('./types.js').Estimates} Estimates */
/** @typedef {import('./types.js').PricePoint} PricePoint */

/**
 * @typedef {Object} TTM
 * @property {number|null} revenue
 * @property {number|null} ebitda
 * @property {number|null} ebit
 * @property {number|null} netIncome
 * @property {number|null} eps
 * @property {number|null} operatingCashFlow
 * @property {number|null} capex
 * @property {number|null} dividendsPerShare
 * @property {number|null} taxRate            effective rate, unclamped (derived helpers clamp it)
 * @property {number|null} interestExpense
 */

/**
 * @typedef {Object} Balance
 * @property {number|null} totalDebt
 * @property {number|null} cashAndEquivalents
 * @property {number|null} totalEquity
 * @property {number|null} bookValuePerShare
 */

/**
 * @typedef {Object} Annual
 * @property {number} fiscalYear
 * @property {string|null} endDate
 * @property {number|null} price              last close on/before the period end
 * @property {number|null} revenue
 * @property {number|null} ebitda
 * @property {number|null} ebit
 * @property {number|null} netIncome
 * @property {number|null} eps
 * @property {number|null} operatingCashFlow
 * @property {number|null} capex
 * @property {number|null} dividendsPerShare
 * @property {number|null} sharesOutstanding
 * @property {number|null} totalDebt
 * @property {number|null} cashAndEquivalents
 * @property {number|null} totalEquity
 * @property {number|null} bookValuePerShare
 */

/**
 * @typedef {Object} FinancialSnapshot
 * @property {string} ticker
 * @property {string} name
 * @property {string} sector
 * @property {string|null} industry
 * @property {string} currency
 * @property {string|null} reportCurrency
 * @property {string|null} asOf
 * @property {number|null} price
 * @property {number|null} previousClose
 * @property {number|null} sharesOutstanding
 * @property {number|null} marketCap
 * @property {TTM} ttm
 * @property {Balance} balance
 * @property {Estimates} estimates
 * @property {Annual[]} history               oldest first, up to MAX_HISTORY_YEARS
 * @property {string[]} dataWarnings
 */

/**
 * @typedef {Object} NormalizeInput
 * @property {Quote} quote
 * @property {CompanyProfile} profile
 * @property {Statement[]} ttmIncome
 * @property {Statement[]} ttmCashFlow
 * @property {Statement[]} quarterBalance
 * @property {Statement[]} annualIncome
 * @property {Statement[]} annualBalance
 * @property {Statement[]} annualCashFlow
 * @property {Estimates|null} estimates
 * @property {PricePoint[]} priceHistory
 * @property {Date} now
 */

export const MAX_HISTORY_YEARS = 10;
/** Reports older than this are flagged as stale. */
export const STALE_REPORT_MONTHS = 15;
/** Years of annual EPS used for the historical growth fallback. */
export const GROWTH_LOOKBACK_YEARS = 5;
/** A year-end price is only matched if a close exists this close to the period end. */
export const YEAR_END_PRICE_TOLERANCE_DAYS = 31;
const DAY_MS = 86_400_000;

/**
 * @param {unknown} x
 * @returns {number|null}
 */
export function num(x) {
  return typeof x === 'number' && Number.isFinite(x) ? x : null;
}

/**
 * @template {Statement} T
 * @param {T[]} statements
 * @returns {T|null} the most recent statement by fiscal year and quarter
 */
function latest(statements) {
  if (!statements?.length) return null;
  return [...statements].sort(byPeriodDesc)[0];
}

/** @param {Statement} a @param {Statement} b */
function byPeriodDesc(a, b) {
  return b.fiscalYear - a.fiscalYear || (b.fiscalQuarter ?? 0) - (a.fiscalQuarter ?? 0);
}

/**
 * Effective tax rate from pre-tax and net income; null when it can't be inferred.
 * @param {number|null} pretax
 * @param {number|null} net
 */
export function effectiveTaxRate(pretax, net) {
  if (pretax === null || net === null || pretax <= 0) return null;
  return (pretax - net) / pretax;
}

/**
 * Compound annual EPS growth over up to `lookback` years. Null unless both
 * endpoints are positive (growth from a loss is not meaningful).
 * @param {Array<{ fiscalYear: number, eps: number|null }>} annual
 * @param {number} [lookback]
 */
export function historicalEpsGrowth(annual, lookback = GROWTH_LOOKBACK_YEARS) {
  const points = annual
    .filter((a) => a.eps !== null)
    .sort((a, b) => a.fiscalYear - b.fiscalYear)
    .slice(-(lookback + 1));
  if (points.length < 2) return null;
  const first = points[0];
  const last = points[points.length - 1];
  const years = last.fiscalYear - first.fiscalYear;
  if (years <= 0 || /** @type {number} */ (first.eps) <= 0 || /** @type {number} */ (last.eps) <= 0)
    return null;
  return Math.pow(/** @type {number} */ (last.eps) / /** @type {number} */ (first.eps), 1 / years) - 1;
}

/**
 * Last close on or before `isoDate`, within the tolerance window.
 * @param {PricePoint[]} sortedAsc
 * @param {string|null} isoDate
 */
export function closeOnOrBefore(sortedAsc, isoDate) {
  if (!isoDate) return null;
  const target = Date.parse(isoDate);
  if (Number.isNaN(target)) return null;
  for (let i = sortedAsc.length - 1; i >= 0; i--) {
    const t = Date.parse(sortedAsc[i].date);
    if (t <= target) return target - t <= YEAR_END_PRICE_TOLERANCE_DAYS * DAY_MS ? sortedAsc[i].close : null;
  }
  return null;
}

/**
 * @param {number|null} a
 * @param {number|null} b
 */
function divide(a, b) {
  return a === null || b === null || b === 0 ? null : a / b;
}

/**
 * @param {NormalizeInput} input
 * @returns {FinancialSnapshot}
 */
export function normalize(input) {
  const { quote, profile, now } = input;
  /** @type {string[]} */
  const warnings = [];

  const ttmInc = latest(input.ttmIncome);
  const ttmCf = latest(input.ttmCashFlow);
  const bal = latest(input.quarterBalance) ?? latest(input.annualBalance);
  const lastAnnualInc = latest(input.annualIncome);

  const price = num(quote?.price);
  const sharesOutstanding = num(ttmInc?.sharesOutstanding) ?? num(bal?.sharesOutstanding);
  const marketCap = price !== null && sharesOutstanding !== null ? price * sharesOutstanding : null;
  const totalEquity = num(bal?.totalEquity);

  if (price === null || price <= 0) warnings.push('No valid share price.');
  if (sharesOutstanding === null || sharesOutstanding <= 0) warnings.push('Shares outstanding missing.');
  if (!ttmInc) warnings.push('No trailing-twelve-month figures; most metrics will be N/A.');

  const newest = [ttmInc, bal].filter(Boolean).map((s) => /** @type {Statement} */ (s).endDate)[0] ?? null;
  if (newest) {
    const ageMonths = (now.getTime() - Date.parse(newest)) / (DAY_MS * 30.44);
    if (ageMonths > STALE_REPORT_MONTHS) {
      warnings.push(`Latest report ends ${newest}; figures may be stale.`);
    }
  }
  if (profile.reportCurrency && profile.reportCurrency !== profile.currency) {
    warnings.push(`Reports are published in ${profile.reportCurrency}, converted to ${profile.currency}.`);
  }

  /** @type {TTM} */
  const ttm = {
    revenue: num(ttmInc?.revenue),
    ebitda: num(ttmInc?.ebitda),
    ebit: num(ttmInc?.ebit),
    netIncome: num(ttmInc?.netIncome),
    eps: num(ttmInc?.eps),
    operatingCashFlow: num(ttmCf?.operatingCashFlow),
    capex: num(ttmCf?.capex),
    dividendsPerShare: num(ttmInc?.dividendsPerShare) ?? num(lastAnnualInc?.dividendsPerShare),
    taxRate: effectiveTaxRate(num(ttmInc?.pretaxIncome), num(ttmInc?.netIncome)),
    interestExpense: null,
  };

  /** @type {Balance} */
  const balance = {
    totalDebt: num(bal?.totalDebt),
    cashAndEquivalents: num(bal?.cashAndEquivalents),
    totalEquity,
    bookValuePerShare: divide(totalEquity, sharesOutstanding),
  };

  const history = buildHistory(input);

  /** @type {Estimates} */
  let estimates = {
    forwardEps: num(input.estimates?.forwardEps),
    epsGrowthRate: num(input.estimates?.epsGrowthRate),
    source: input.estimates?.source ?? 'none',
  };
  if (estimates.epsGrowthRate === null) {
    const growth = historicalEpsGrowth(history);
    estimates = { ...estimates, epsGrowthRate: growth, source: growth === null ? 'none' : 'historical' };
  }

  return {
    ticker: quote?.ticker ?? profile.ticker,
    name: profile.name,
    sector: profile.sector,
    industry: profile.industry ?? null,
    currency: profile.currency,
    reportCurrency: profile.reportCurrency ?? null,
    asOf: quote?.asOf ?? null,
    price,
    previousClose: num(quote?.previousClose),
    sharesOutstanding,
    marketCap,
    ttm,
    balance,
    estimates,
    history,
    dataWarnings: warnings,
  };
}

/**
 * Merges annual income, balance and cash-flow statements by fiscal year.
 * @param {NormalizeInput} input
 * @returns {Annual[]}
 */
function buildHistory(input) {
  const prices = [...(input.priceHistory ?? [])].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  /** @type {Map<number, Statement[]>} */
  const byYear = new Map();
  for (const s of [
    ...(input.annualIncome ?? []),
    ...(input.annualBalance ?? []),
    ...(input.annualCashFlow ?? []),
  ]) {
    byYear.set(s.fiscalYear, [...(byYear.get(s.fiscalYear) ?? []), s]);
  }
  return [...byYear.entries()]
    .sort(([a], [b]) => a - b)
    .slice(-MAX_HISTORY_YEARS)
    .map(([fiscalYear, parts]) => {
      /** @param {keyof Statement} key */
      const pick = (key) => {
        for (const p of parts) {
          const v = num(p[key]);
          if (v !== null) return v;
        }
        return null;
      };
      const endDate = parts.find((p) => p.endDate)?.endDate ?? null;
      const sharesOutstanding = pick('sharesOutstanding');
      const totalEquity = pick('totalEquity');
      return {
        fiscalYear,
        endDate,
        price: closeOnOrBefore(prices, endDate),
        revenue: pick('revenue'),
        ebitda: pick('ebitda'),
        ebit: pick('ebit'),
        netIncome: pick('netIncome'),
        eps: pick('eps'),
        operatingCashFlow: pick('operatingCashFlow'),
        capex: pick('capex'),
        dividendsPerShare: pick('dividendsPerShare'),
        sharesOutstanding,
        totalDebt: pick('totalDebt'),
        cashAndEquivalents: pick('cashAndEquivalents'),
        totalEquity,
        bookValuePerShare: divide(totalEquity, sharesOutstanding),
      };
    });
}
