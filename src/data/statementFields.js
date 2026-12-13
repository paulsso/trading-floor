// @ts-check
/** Which Statement fields belong to each statement type. */

const COMMON = ['period', 'fiscalYear', 'fiscalQuarter', 'endDate', 'reportDate', 'sharesOutstanding'];

export const INCOME_FIELDS = [
  ...COMMON,
  'revenue',
  'ebitda',
  'ebit',
  'pretaxIncome',
  'netIncome',
  'eps',
  'dividendsPerShare',
];
export const BALANCE_FIELDS = [...COMMON, 'totalDebt', 'cashAndEquivalents', 'totalEquity', 'totalAssets'];
export const CASH_FLOW_FIELDS = [...COMMON, 'operatingCashFlow', 'capex', 'freeCashFlow'];

/**
 * @param {Record<string, unknown>} statement
 * @param {string[]} fields
 * @returns {import('./types.js').Statement}
 */
export function pickFields(statement, fields) {
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const f of fields) out[f] = statement[f] ?? null;
  return /** @type {import('./types.js').Statement} */ (/** @type {unknown} */ (out));
}
