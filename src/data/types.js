// @ts-check
/**
 * Provider-neutral data shapes. Every DataProvider (and the /server proxy)
 * returns these; upstream-specific quirks (units, currency conversion, field
 * names) are resolved in server/providers/* before data reaches the browser.
 *
 * Money is in full units (not millions) of the stock-price currency.
 */

/**
 * @typedef {Object} Quote
 * @property {string} ticker
 * @property {number|null} price             last close
 * @property {number|null} previousClose
 * @property {number|null} change            price − previousClose
 * @property {number|null} changePercent     decimal, e.g. 0.012 = +1.2%
 * @property {string} currency               e.g. 'SEK'
 * @property {string|null} asOf              ISO date of the last close
 */

/**
 * @typedef {Object} CompanyProfile
 * @property {string} ticker
 * @property {string} name
 * @property {string} sector                 normalized sector key, e.g. 'Industrials'
 * @property {string|null} industry
 * @property {string|null} exchange
 * @property {string|null} country
 * @property {string} currency               stock-price currency
 * @property {string|null} reportCurrency    currency of the published reports
 */

/**
 * @typedef {'annual'|'ttm'|'quarter'} Period
 */

/**
 * One reporting period. Income, balance-sheet and cash-flow statements share
 * this shape; each method fills in the fields relevant to it (others null).
 * @typedef {Object} Statement
 * @property {Period} period
 * @property {number} fiscalYear
 * @property {number|null} fiscalQuarter     1–4 for quarters, null otherwise
 * @property {string|null} endDate           ISO date
 * @property {string|null} reportDate        ISO date the report was published
 * @property {number|null} [revenue]
 * @property {number|null} [ebitda]
 * @property {number|null} [ebit]
 * @property {number|null} [pretaxIncome]
 * @property {number|null} [netIncome]
 * @property {number|null} [eps]
 * @property {number|null} [dividendsPerShare]
 * @property {number|null} [sharesOutstanding]
 * @property {number|null} [totalDebt]
 * @property {number|null} [cashAndEquivalents]
 * @property {number|null} [totalEquity]
 * @property {number|null} [totalAssets]
 * @property {number|null} [operatingCashFlow]
 * @property {number|null} [capex]
 * @property {number|null} [freeCashFlow]
 */

/**
 * @typedef {Object} Estimates
 * @property {number|null} forwardEps
 * @property {number|null} epsGrowthRate     decimal, e.g. 0.12
 * @property {'analyst'|'historical'|'none'} source
 */

/**
 * @typedef {Object} PricePoint
 * @property {string} date                   ISO date
 * @property {number} close
 */

/**
 * @typedef {{ period?: Period, limit?: number }} StatementOptions
 */

export {};
