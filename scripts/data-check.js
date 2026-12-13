// @ts-check
/**
 * Fetches real data for one or more tickers through the upstream adapter and
 * prints the normalized snapshot, so it can be compared with the provider's
 * own company page (e.g. borsdata.se).
 *
 *   npm run data:check -- "VOLV B" "SEB A"
 *   npm run data:check -- "VOLV B" --json      full snapshot as JSON
 *   npm run data:check -- "VOLV B" --record    also save raw responses to .cache/recorded/ (gitignored)
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TtlCache } from '../server/cache.js';
import { BorsdataClient } from '../server/providers/borsdata/BorsdataClient.js';
import { BorsdataProvider } from '../server/providers/borsdata/BorsdataProvider.js';
import { loadSnapshot } from '../src/data/loadSnapshot.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
if (existsSync(`${ROOT}.env`)) process.loadEnvFile(`${ROOT}.env`);

const args = process.argv.slice(2);
const json = args.includes('--json');
const record = args.includes('--record');
const tickers = args.filter((a) => !a.startsWith('--'));

if (!tickers.length) {
  console.error('Usage: npm run data:check -- "VOLV B" [more tickers] [--json] [--record]');
  process.exit(1);
}
if (!process.env.API_KEY) {
  console.error('API_KEY is not set. Copy .env.example to .env and add your Börsdata API key.');
  process.exit(1);
}

const recordDir = `${ROOT}.cache/recorded/`;
if (record) mkdirSync(recordDir, { recursive: true });

const client = new BorsdataClient({
  apiKey: process.env.API_KEY,
  onResponse: record
    ? (path, query, body) => {
        const name = `${path}_${new URLSearchParams(query)}`.replace(/[^a-z0-9]+/gi, '_');
        writeFileSync(`${recordDir}${name}.json`, JSON.stringify(body, null, 2));
      }
    : undefined,
});
const provider = new BorsdataProvider({
  client,
  cache: new TtlCache({ dir: `${ROOT}.cache/borsdata` }),
  country: process.env.MARKET_COUNTRY ?? 'Sweden',
});

const fmt = (/** @type {number|null} */ v, digits = 2) =>
  v === null ? '—' : v.toLocaleString('en-US', { maximumFractionDigits: digits });
const big = (/** @type {number|null} */ v) => (v === null ? '—' : `${fmt(v / 1e9, 1)}B`);

let failed = false;
for (const ticker of tickers) {
  try {
    const s = await loadSnapshot(provider, ticker);
    const peers = await provider.getPeers(ticker).catch(() => []);
    if (json) {
      console.log(JSON.stringify({ snapshot: s, peers }, null, 2));
      continue;
    }
    const pe = s.price !== null && s.ttm.eps ? s.price / s.ttm.eps : null;
    console.log(`\n${s.name} (${s.ticker}) · ${s.sector} / ${s.industry ?? '—'} · ${s.currency}`);
    console.log(`  price        ${fmt(s.price)} (as of ${s.asOf ?? '—'})`);
    console.log(`  market cap   ${big(s.marketCap)}  shares ${fmt(s.sharesOutstanding, 0)}`);
    console.log(`  TTM revenue  ${big(s.ttm.revenue)}  EBITDA ${big(s.ttm.ebitda)}  EBIT ${big(s.ttm.ebit)}`);
    console.log(`  TTM EPS      ${fmt(s.ttm.eps)}  → P/E ${fmt(pe, 1)}  DPS ${fmt(s.ttm.dividendsPerShare)}`);
    console.log(`  equity       ${big(s.balance.totalEquity)}  BVPS ${fmt(s.balance.bookValuePerShare)}`);
    console.log(
      `  debt (gross) ${big(s.balance.totalDebt)}  cash ${big(s.balance.cashAndEquivalents)}  tax ${fmt(s.ttm.taxRate === null ? null : s.ttm.taxRate * 100, 1)}%`,
    );
    console.log(
      `  EPS growth   ${s.estimates.epsGrowthRate === null ? '—' : fmt(s.estimates.epsGrowthRate * 100, 1) + '%'} (${s.estimates.source})`,
    );
    console.log(`  history      ${s.history.map((h) => h.fiscalYear).join(', ') || '—'}`);
    console.log(`  peers        ${peers.join(', ') || '—'}`);
    for (const w of s.dataWarnings) console.log(`  ⚠ ${w}`);
  } catch (err) {
    failed = true;
    console.error(`\n${ticker}: ${err instanceof Error ? err.message : err}`);
  }
}
const { callsToday, dailySoftLimit } = client.stats();
console.log(`\nBörsdata calls this run: ${callsToday} (soft limit ${dailySoftLimit}/day)`);
if (record) console.log(`Raw responses saved to ${recordDir} (gitignored; do not commit).`);
process.exit(failed ? 1 : 0);
