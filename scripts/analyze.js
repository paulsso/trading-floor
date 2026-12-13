// @ts-check
/**
 * Terminal demo of the valuation engine on mock data.
 *
 *   npm run analyze -- "VOLV B"          analysis + valuation models
 *   npm run analyze -- volvo             ambiguous input lists candidates
 *   npm run analyze -- "SAAB B" --json   raw AnalysisService output
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createAnalysisService, DISCLAIMER } from '@tf/core';
import { MockProvider } from '@tf/providers';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const domain = JSON.parse(readFileSync(`${ROOT}config/domain.json`, 'utf8'));
const thresholds = JSON.parse(readFileSync(`${ROOT}config/thresholds.json`, 'utf8'));

const args = process.argv.slice(2);
const json = args.includes('--json');
const input = args.filter((a) => !a.startsWith('--')).join(' ') || 'VOLV B';

const provider = new MockProvider({
  deriveOptions: {
    includeLeasesInDebt: (process.env.INCLUDE_LEASES_IN_DEBT ?? 'true') === 'true',
    fallbackTaxRate: Number(process.env.SWEDISH_TAX_RATE ?? 0.206),
    maxTaxRate: domain.derive.maxTaxRate,
  },
});
const service = createAnalysisService({ provider, domain, thresholds, clock: () => new Date() });

const resolution = await service.resolve(input);
if (!resolution.match) {
  if (!resolution.candidates.length) {
    console.error(`No instrument matches "${input}".`);
    process.exit(1);
  }
  console.log(`"${input}" matches several instruments; pick one:`);
  for (const c of resolution.candidates) console.log(`  ${c.ticker.padEnd(8)} ${c.name}`);
  process.exit(0);
}

const id = resolution.match.instrumentId;
const analysis = await service.analyze(id);
const [dcf, ddm, graham] = await Promise.all(['dcf', 'ddm', 'graham'].map((m) => service.valuate(id, m)));

if (json) {
  console.log(JSON.stringify({ analysis, valuation: { dcf, ddm, graham } }, null, 2));
  process.exit(0);
}

const nf = (/** @type {number} */ d) => new Intl.NumberFormat('en-GB', { maximumFractionDigits: d });
const fmt = (/** @type {any} */ m) => {
  if (m.status === 'none') return '—';
  if (m.value === null) return 'N/A';
  if (m.format === 'percent') return `${nf(1).format(m.value * 100)}%`;
  if (m.format === 'multiple') return `${nf(1).format(m.value)}×`;
  return nf(2).format(m.value);
};
const big = (/** @type {number|null} */ v) => (v === null ? '—' : `${nf(1).format(v / 1e9)} bn`);
const a = analysis.instrument;

console.log(`\n${a.name} (${a.ticker}) · ${a.sector.sectorId} / ${a.sector.branchId} · ${a.segment ?? ''}`);
console.log(
  `${a.currency} ${a.price}  · Mcap ${big(a.marketCap)} · Prices as of ${a.priceDate} close · Fundamentals as of ${a.fundamentalsAsOf.label}`,
);
if (a.dataNote) console.log(`ℹ ${a.dataNote}`);
const s = analysis.summary;
console.log(
  `\nSignal summary: ${s.cheap} cheap · ${s.fair} fair · ${s.expensive} expensive · ${s.na} n/a  (profile: ${analysis.profile.id})`,
);
if (analysis.profile.caveat) console.log(`  ${analysis.profile.caveat.text}`);
for (const f of analysis.flags) console.log(`  ⚠ ${f.message}`);

let category = '';
for (const m of analysis.metrics) {
  if (m.category !== category) {
    category = m.category;
    console.log(`\n${category.toUpperCase()}`);
  }
  const signal = m.signal ? `[${m.signal.toUpperCase()}]` : '';
  const why = m.explanation && m.signal !== 'n/a' ? m.explanation : (m.warnings[0] ?? '');
  const tag = m.lessMeaningful ? ' (less meaningful)' : m.primary ? ' *' : '';
  console.log(`  ${(m.label + tag).padEnd(38)} ${fmt(m).padStart(9)}  ${signal.padEnd(12)} ${why}`);
}

console.log('\nINTRINSIC VALUE');
for (const v of [dcf, ddm, graham]) {
  const iv =
    v.intrinsicValuePerShare === null ? 'N/A' : `${a.currency} ${nf(2).format(v.intrinsicValuePerShare)}`;
  const mos = v.marginOfSafety === null ? '' : `margin of safety ${nf(0).format(v.marginOfSafety * 100)}%`;
  console.log(`  ${v.model.label.padEnd(38)} ${iv.padStart(14)}  ${mos}  ${v.warnings.join('; ')}`);
}
for (const w of analysis.warnings) console.log(`  · ${w}`);
console.log(`\n* counted in the signal summary.   ${DISCLAIMER}\n`);
