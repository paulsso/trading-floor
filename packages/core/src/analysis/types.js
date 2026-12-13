// @ts-check
/**
 * Shared domain types (spec §4.2). Values are numbers in base units of
 * `currency`; nothing is ever coerced to 0 when missing.
 */

/** @typedef {import('../facts/factValue.js').FactValue} FactValue */

/** @typedef {{ sectorId: string, branchId: string|null, profileId: string|null }} SectorRef */

/**
 * @typedef {Object} ShareClass
 * @property {string} instrumentId
 * @property {string} ticker
 * @property {string|null} shareClass     'A' | 'B' | null
 * @property {number|null} price
 * @property {number|null} shares         per-class share count, when known
 * @property {number|null} votesPerShare
 */

/**
 * @typedef {Object} FinancialSnapshot
 * @property {string} instrumentId
 * @property {string} entityId
 * @property {string} ticker
 * @property {string} name
 * @property {string|null} isin
 * @property {string|null} segment          'large' | 'mid' | 'small' | …
 * @property {string} currency              price currency
 * @property {string} priceDate             last close date (ISO)
 * @property {number|null} price            selected class's last close
 * @property {number|null} previousClose
 * @property {number|null} marketCap        spec §5.2
 * @property {ShareClass[]} shareClasses
 * @property {SectorRef} sector
 * @property {Record<string, FactValue>} r12        flow concepts, trailing 12 months (plus latest annual `dps`)
 * @property {Record<string, FactValue>} latest     instant concepts, latest balance sheet
 * @property {Record<string, FactValue>} derived    total_debt, net_debt, fcf, ebitda, nopat, …
 * @property {Record<string, FactValue>} [r12YearAgo] flows one year earlier (for YoY checks)
 * @property {{ periodEnd: string, publishedAt: string|null, label: string }} fundamentalsAsOf
 * @property {string|null} [dataNote]       provenance note shown with mock data
 * @property {string[]} warnings
 */

/**
 * One fiscal year, for historical multiples (spec §4.4 "History").
 * @typedef {Object} AnnualPoint
 * @property {number} fiscalYear
 * @property {string} periodEnd
 * @property {number|null} avgPrice           the year's average close of the selected class
 * @property {Record<string, FactValue>} facts
 * @property {Record<string, FactValue>} derived
 */

/**
 * @typedef {Object} InstrumentSummary
 * @property {string} instrumentId
 * @property {string} ticker
 * @property {string} name
 * @property {string|null} isin
 * @property {string|null} segment
 * @property {string} sector
 * @property {string|null} shareClass
 * @property {string} currency
 */

export {};
