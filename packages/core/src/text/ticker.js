// @ts-check
import { isValidIsin } from './isin.js';

const TICKER_PATTERN = /^[\p{Lu}0-9 &.-]{1,20}$/u;

/**
 * Spec §5.1: Unicode-aware upper-casing (Å/Ä/Ö kept), with `-`, `.` and `_`
 * mapped to a space. `volv-b`, `VOLV.B` and `volv b` all → `VOLV B`.
 * @param {string} input
 */
export function normalizeTicker(input) {
  return String(input ?? '')
    .trim()
    .toLocaleUpperCase('sv-SE')
    .replace(/[-._]+/g, ' ')
    .replace(/\s+/g, ' ');
}

/** @param {string} input */
export function isValidTicker(input) {
  return TICKER_PATTERN.test(normalizeTicker(input));
}

/** Lower-cased, diacritics kept, punctuation and legal-form noise removed. @param {string} name */
export function normalizeName(name) {
  return String(name ?? '')
    .toLocaleLowerCase('sv-SE')
    .replace(/\(publ\)/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\b(ab|aktiebolag|aktiebolaget|oyj|asa|plc|inc)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * @typedef {{ instrumentId: string, ticker: string, name: string, isin: string|null }} ResolvableInstrument
 * @typedef {{ match: ResolvableInstrument|null, candidates: ResolvableInstrument[], method: 'ticker'|'isin'|'name'|'fuzzy'|null }} Resolution
 */

/**
 * InstrumentResolver (spec §5.1): exact ticker → ISIN → exact name → fuzzy
 * name. One strong match resolves; otherwise up to `limit` candidates.
 * @param {string} input
 * @param {ResolvableInstrument[]} instruments
 * @param {{ limit?: number }} [options]
 * @returns {Resolution}
 */
export function resolveInstrument(input, instruments, { limit = 5 } = {}) {
  const raw = String(input ?? '').trim();
  if (!raw) return { match: null, candidates: [], method: null };

  const ticker = normalizeTicker(raw);
  const byTicker = instruments.filter((i) => normalizeTicker(i.ticker) === ticker);
  if (byTicker.length === 1) return { match: byTicker[0], candidates: byTicker, method: 'ticker' };

  const upper = raw.toUpperCase();
  if (isValidIsin(upper)) {
    const byIsin = instruments.filter((i) => i.isin === upper);
    if (byIsin.length === 1) return { match: byIsin[0], candidates: byIsin, method: 'isin' };
  }

  const name = normalizeName(raw);
  const byName = instruments.filter((i) => normalizeName(i.name) === name);
  if (byName.length === 1) return { match: byName[0], candidates: byName, method: 'name' };

  const candidates = rankFuzzy(raw, instruments).slice(0, limit);
  return {
    match: candidates.length === 1 ? candidates[0] : null,
    candidates,
    method: candidates.length ? 'fuzzy' : null,
  };
}

/**
 * Typeahead ranking: ticker prefix, then name prefix, then substring.
 * @param {string} query
 * @param {ResolvableInstrument[]} instruments
 * @returns {ResolvableInstrument[]}
 */
export function rankFuzzy(query, instruments) {
  const t = normalizeTicker(query);
  const n = normalizeName(query);
  if (!t && !n) return [];
  /** @param {ResolvableInstrument} i */
  const score = (i) => {
    const it = normalizeTicker(i.ticker);
    const iname = normalizeName(i.name);
    if (it === t) return 0;
    if (it.startsWith(t)) return 1;
    if (n && iname.startsWith(n)) return 2;
    if (n && iname.split(' ').some((w) => w.startsWith(n))) return 3;
    if ((n && iname.includes(n)) || it.includes(t)) return 4;
    if (i.isin && i.isin === query.trim().toUpperCase()) return 0;
    return Infinity;
  };
  return instruments
    .map((i) => ({ i, s: score(i) }))
    .filter((x) => x.s !== Infinity)
    .sort((a, b) => a.s - b.s || a.i.ticker.localeCompare(b.i.ticker, 'sv'))
    .map((x) => x.i);
}
