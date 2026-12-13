// @ts-check
/**
 * Maps Börsdata sector/branch names (Swedish or English) to the normalized
 * sector keys used by the domain layer (thresholds, Financials exemption,
 * cyclical list). Matching is by name because Börsdata's numeric ids are not
 * documented as stable; branch names are checked first because they are more
 * specific (e.g. "Fastighetsbolag" inside the "Finans & Fastighet" sector).
 */

/** @type {Array<[RegExp, string]>} */
const BRANCH_RULES = [
  [/fastighet|real estate/i, 'Real Estate'],
  [/bank/i, 'Financials'],
  [/investmentbolag|investment compan/i, 'Financials'],
  [/fordon|^bil(ar)?\b|automotive|\bautos?\b/i, 'Autos'],
];

/** @type {Array<[RegExp, string]>} */
const SECTOR_RULES = [
  [/finans|financ/i, 'Financials'],
  [/fastighet|real estate/i, 'Real Estate'],
  [/industri|industrial/i, 'Industrials'],
  [/informationsteknik|teknologi|technology|^it$/i, 'Technology'],
  [/dagligvar|consumer staples/i, 'Consumer Staples'],
  [/sällanköp|consumer discretionary|consumer cyclical/i, 'Consumer Discretionary'],
  [/hälso|health/i, 'Health Care'],
  [/råvar|material/i, 'Materials'],
  [/energi|energy/i, 'Energy'],
  [/kraft|utilit/i, 'Utilities'],
  [/telekom|communication/i, 'Communication Services'],
];

/**
 * @param {string|null|undefined} sectorName
 * @param {string|null|undefined} branchName
 * @returns {string} normalized sector key, or the raw sector name, or 'Unknown'
 */
export function mapSector(sectorName, branchName) {
  for (const [re, key] of BRANCH_RULES) if (branchName && re.test(branchName)) return key;
  for (const [re, key] of SECTOR_RULES) if (sectorName && re.test(sectorName)) return key;
  return sectorName || 'Unknown';
}
