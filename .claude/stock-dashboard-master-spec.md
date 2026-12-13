# Nordic Stock Valuation Dashboard: Master Specification

> **For the coding agent.** This is the single source of truth for the project. Read it all before writing code, then build in the order of **§15 Milestones**. After each milestone, stop and report what was built, the test results, and any deviations from this document.
>
> External services (data sources, the MCP SDK, the Anthropic API) are described by intent. **Milestone 0 verifies every external endpoint, format, rate limit and licence term** before an adapter is written. Code snippets show intent, not exact API.

---

## 0. Decisions log

Owner decisions made after this spec was written. They override the sections they name. Evidence is in `docs/sources.md`.

| Date | Decision | Overrides |
|---|---|---|
| 2026-12-13 | **End-of-day prices are crawled, not bought.** Primary `PriceSource` = Avanza's public site API (`PRICE_SOURCE=avanza`). Yahoo Finance's chart API is an opt-in cross-check and dividend/split source (`PRICE_CROSSCHECK_SOURCE=yahoo`), off by default because its robots.txt disallows crawling | §1.1 "only purchased data", §3.1 EOD row, §14 `PRICE_*` |
| 2026-12-13 | **Press releases are crawled from MFN's public HTML company pages** (`PRESS_RELEASE_SOURCE=mfn-html`; robots.txt allows them, only feed formats are disallowed). Cision RSS is the backup. `MFN_FEED_ID` stays optional | §3.1 press-release row, §7.1 |
| 2026-12-13 | **Crawler conduct:** honest User-Agent with `INGEST_CONTACT_EMAIL`, robots.txt respected, ≤ 1 req/s per host by default, `Retry-After` and backoff honoured, no blocking evasion. Real crawled data stays in a private single-user deployment (`PRICE_LICENSE_ALLOWS_REDISTRIBUTION=false`) | §3.10 politeness, §11 |
| 2026-12-13 | **Initial watchlist:** Volvo B, Ericsson B, Saab B (`config/watchlist.json`). Ingestion, fixtures and E2E start with these; the full main-market universe follows later | §3.9 universe v1, §3.10 backfill |

---

## 1. Product overview

### 1.1 What we're building

A personal analysis dashboard for **Swedish (later Nordic) listed stocks**. It answers three questions about a company:

1. **Is it cheap or expensive?** Valuation metrics compared against peers and the company's own history, plus intrinsic-value models.
2. **What kind of business is it, and what could hurt it?** A sourced business profile: customers, market constraints, vulnerabilities, ownership, competitors.
3. **What's happening?** A news feed of press releases and register events with brief summaries, filterable through the business insights.

All data lives in **our own database**, built from primary sources (regulatory filings, regulator registers, company press releases). The only purchased data is end-of-day prices. AI agents can use the same engine through an **MCP server**.

### 1.2 Principles

| # | Principle |
|---|---|
| P1 | **Educational, not advice.** Output describes valuation signals and restates company disclosures. It never says buy/sell, never predicts prices, and never grades a business. A footer disclaimer is always visible: *"For educational purposes only. Not financial advice."* |
| P2 | **Own the data.** Every number comes from our database and carries its provenance (source document, location, method, confidence). |
| P3 | **Validate with redundancy.** Sources cross-check each other. Failed checks go to a review queue, never silently into metrics. |
| P4 | **Evidence for every claim.** AI-extracted numbers and insights must appear verbatim in their source, and code verifies it. |
| P5 | **Works offline.** `DATA_PROVIDER=mock` runs the entire app on fixtures, with no keys and no network. CI always runs this way. |
| P6 | **Reusable abstractions.** Shared behaviour lives in abstract base classes, and adding a metric, source, tool or pipeline stage means adding one class plus registration. |
| P7 | **Tested.** Every feature ships with unit tests, and CI gates on lint, types, coverage, contract snapshots and end-to-end tests. |
| P8 | **One engine, many consumers.** The web UI, the MCP server and the news pipeline call the same domain services, so they always agree. |

### 1.3 Scope

**In scope (v1):** Nasdaq Stockholm main market (Large/Mid/Small Cap); end-of-day data; annual (ESEF) and quarterly (extracted) fundamentals; valuation metrics, signals and models; business profile with AI extraction; news feed; MCP server; data-quality admin UI.

**Later (v2+):** First North / Spotlight (no ESEF, extraction only); other Nordic markets; pre-ESEF history; analyst estimates; technical indicators; alerts; multi-user and sync; OAuth for MCP.

**Never:** order placement, broker integration, portfolio management, buy/sell recommendations.

---

## 2. System architecture

### 2.1 Overview

```
 EXTERNAL SOURCES                      INGESTION                         STORAGE
┌─────────────────────┐      ┌──────────────────────────────┐     ┌──────────────────────┐
│ ESMA FIRDS, GLEIF   │      │ apps/ingest                  │     │ packages/datastore   │
│ filings.xbrl.org    │─────▶│  Scheduler → Jobs            │────▶│  SQLite (WAL)        │
│ Press releases      │      │  Source adapters             │     │  facts, prices,      │
│ Finansinspektionen  │      │  Extractors · Mappers        │     │  documents, holdings │
│ Bolagsverket        │      │  Validators · Review queue   │     │  raw document store  │
│ EOD price vendor    │      └──────────────────────────────┘     └──────────┬───────────┘
└─────────────────────┘                                                      │
                                                                             ▼
 CONSUMERS                                     DOMAIN (pure)
┌──────────────────┐   ┌───────────────┐   ┌──────────────────────────────────────────┐
│ apps/web (Vite)  │──▶│ apps/proxy    │──▶│ packages/core                            │
│  dashboard +     │   │  REST /api/*  │   │  AnalysisService · Metrics · Signals     │
│  /admin/data     │   │  LLM services │   │  ValuationModels · SectorProfiles        │
└──────────────────┘   └───────────────┘   │  News pipeline · Fundamentals pipeline   │
┌──────────────────┐                       │  DataProvider (abstract)                 │
│ apps/mcp         │──────────────────────▶│   └ DatastoreProvider / MockProvider     │
│  stdio + HTTP    │                       └──────────────────────────────────────────┘
└──────────────────┘
```

### 2.2 Repository layout (npm workspaces)

```
/
├─ package.json                      # "workspaces": ["packages/*", "apps/*"], "type": "module"
├─ packages/
│  ├─ core/                          # pure domain logic: no network, no DB, no DOM
│  │  └─ src/{analysis,metrics,valuation,signals,sectors,news,fundamentals,math,text,i18n}/
│  ├─ datastore/                     # schema, migrations, repositories, FactQuery
│  ├─ sources/                       # external source adapters (all external I/O)
│  └─ providers/                     # DataProvider implementations + fixtures
│     └─ src/{DataProvider.js, DatastoreProvider.js, MockProvider.js, CachedProvider.js, fixtures/}
├─ apps/
│  ├─ web/                           # Vite + Tailwind single-page app
│  ├─ proxy/                         # REST API for the web app; hosts LLM-backed services
│  ├─ ingest/                        # scheduler, jobs, extraction, validation, review, CLI
│  └─ mcp/                           # MCP server (stdio + Streamable HTTP)
├─ config/                           # taxonomy, sector overrides, concept maps, feed registries, prompts
├─ data/                             # gitignored: db file, documents/, backups/, uploads/
├─ docs/                             # sources.md, metric-definitions.md, runbooks
└─ .github/workflows/
```

### 2.3 Layer rules

- `packages/core` is **pure**: no DOM, network, filesystem or DB access, and no `Date.now()` (inject a clock). It's fully unit-testable.
- All external network access lives in `packages/sources` (ingest) or in clearly named LLM clients in `apps/proxy` / `apps/ingest`.
- The UI never calls a data source. Web → proxy → `AnalysisService` → `DataProvider` → datastore.
- Secrets live only in server-side env vars and never reach the browser, logs or snapshots.

### 2.4 Tech stack

| Concern | Choice |
|---|---|
| Language | JavaScript (ES2022+, ES modules), `// @ts-check` + JSDoc types everywhere; typechecked with `tsc --noEmit --allowJs --checkJs` |
| Runtime | Node.js ≥ 20 |
| Web build / styling | Vite; Tailwind CSS v4 (`@tailwindcss/vite`), dark mode via the `class` strategy |
| Charts | Chart.js behind a `ChartAdapter` (swappable) |
| Server framework | Express or Hono (proxy, MCP HTTP) |
| Database | SQLite (WAL) via `better-sqlite3`, behind repositories; SQL kept portable to PostgreSQL |
| Schemas | Zod (`zod/v4`) for every external payload, API and LLM output |
| PDF | `pdfjs-dist` for text and layout extraction |
| LLM | Anthropic Messages API (`@anthropic-ai/sdk`) |
| MCP | MCP TypeScript SDK v2 (`@modelcontextprotocol/server`), spec revision `2026-07-28` |
| Tests | Vitest + jsdom (unit), supertest (HTTP), Playwright (E2E) |
| Quality | ESLint (flat config), Prettier, Husky + lint-staged |
| CI/CD | GitHub Actions |

### 2.5 Shared abstractions pattern

Abstract classes are enforced in the constructor (`if (new.target === Base) throw new TypeError('abstract')`), and abstract methods throw `NotImplementedError`. Registries keep **deterministic order** and reject duplicate ids. One class per file, with the file name equal to the class name.

---

## 3. Data platform

### 3.1 Sources

| Data | Source | Method | Notes |
|---|---|---|---|
| Instrument master (ISIN, name, venue, currency, class) | ESMA FIRDS reference data + the price vendor's exchange symbol list | Bulk download, daily delta | Free |
| Entity identity (LEI, legal name) | GLEIF API (ISIN ↔ LEI) | API | Free |
| Swedish org. number, SNI industry code | Bolagsverket high-value datasets | API / weekly bulk | Free; needs client credentials |
| **Annual financial statements** | **ESEF annual reports** via the filings.xbrl.org JSON:API, using the **xBRL-JSON** output | Tagged facts, no PDF parsing | Regulated-market issuers only; the repository is not complete; ESEF history starts around FY2020–21 (~5 years) |
| Annual-report text | The same ESEF package (XHTML) → PDF registry → user upload | Text extraction | Feeds the business profile |
| **Quarterly / interim figures** | Interim and year-end reports (delårsrapport, bokslutskommuniké): press releases + PDF attachments | **Extraction** (§3.6) | The hardest part of the platform |
| Press releases | MFN feed (aggregates Nordic listed-company releases) → fallback registry of company IR/RSS feeds | API / feeds | MFN issues the feed id; **access and terms are confirmed in M0** |
| Insider transactions | Finansinspektionen insider register | Export / fetch per FI's terms | FI data is free to reuse |
| Short positions | Finansinspektionen short-selling register | Download | Positions below 0.1% aren't published |
| Shares outstanding & votes per class | ESEF (year end) + month-end share-count press releases + interim reports | Facts + extraction | Fallback: net income to owners ÷ EPS (flagged approximate) |
| Dividends | ESEF DPS + AGM/dividend press releases | Facts + extraction | |
| **End-of-day prices, splits** | **Paid EOD vendor** behind `PriceSource` | API | The only paid source; **its licence governs any sharing** |
| Private competitors' financials | Bolagsverket digitally filed annual reports (limited companies) | iXBRL via API | Business-tab competitor cards |
| Analyst estimates | None | — | `forward_pe` and `peg` are disabled (hidden) |

### 3.2 Storage and layers

- **Raw:** immutable documents in `data/documents/<sha256[0:2]>/<sha256>.<ext>`, kept forever, so everything can be re-extracted.
- **Staged:** candidate facts with validation results and confidence.
- **Curated:** accepted facts, prices, holdings. Metrics read only from curated data.
- **Backups:** nightly SQLite online backup to `data/backups/`, keeping 14 daily and 8 weekly copies.

### 3.3 Schema (abridged; full DDL in `packages/datastore/migrations/`)

```sql
entities(id PK, lei UNIQUE, org_nr, legal_name, display_name, aliases_json, country,
         sni_code, sector_id, branch_id, created_at)
instruments(id PK, entity_id FK, isin, mic, ticker, share_class, currency,
            type,            -- share|pref|other
            segment,         -- large|mid|small|first_north|other
            listed_from, listed_to)
isin_history(instrument_id FK, isin, valid_from, valid_to)
documents(id PK, entity_id FK,
          kind,              -- esef|annual_pdf|interim|press_release|fi_export|upload|other
          url, sha256 UNIQUE, published_at, period_end, language, mime, storage_path, fetched_at)
concepts(id PK, label, statement /*IS|BS|CF|SHARE|KPI*/, unit_kind, sign_convention, description)
facts(id PK, entity_id FK, concept_id FK,
      period_start, period_end,
      period_type,           -- FY|Q|H|YTD|R12|INSTANT
      value REAL, unit, currency, dimensions_json,     -- null = consolidated
      source_document_id FK, source_locator,           -- xbrl element id | page/table/row
      method,                -- xbrl|extracted|derived|manual
      derivation_json,       -- input fact ids for derived facts
      confidence REAL,
      status,                -- candidate|accepted|rejected|superseded
      first_reported_in FK, superseded_by FK, created_at, accepted_at)
prices(instrument_id FK, date, open, high, low, close, adj_close, volume, source,
       PRIMARY KEY(instrument_id, date))
corporate_actions(id PK, instrument_id FK, kind /*split|dividend|rights_issue|bonus*/,
                  ex_date, ratio, amount, currency, source_document_id FK)
share_counts(id PK, instrument_id FK, as_of, shares, votes_per_share, source_document_id FK, method)
insider_transactions(id PK, entity_id FK, person, role, tx_date, published_at, tx_type,
                     isin, volume, price, currency, source_ref)
short_positions(id PK, entity_id FK, as_of, holder, pct, is_aggregate, source_ref)
press_releases(id PK, entity_id FK, document_id FK, published_at, title, lang, kind /*ir|pr*/,
               classification, url, source)
business_profiles(entity_id FK, report_sha256, prompt_version, model, profile_json, created_at)
review_items(id PK, kind, entity_id FK, payload_json, reason, created_at, resolved_at, resolution, resolver)
ingestion_runs(id PK, job, params_json, started_at, finished_at, status, counts_json, error)
```

### 3.4 Canonical concepts

| Group | Concepts |
|---|---|
| Income statement | `revenue`, `gross_profit`, `ebit`, `depreciation_amortisation`, `profit_before_tax`, `income_tax`, `net_income_owners`, `eps_basic`, `eps_diluted` |
| Cash flow | `cfo`, `capex_ppe`, `capex_intangibles`, `dividends_paid` |
| Balance sheet | `cash`, `total_assets`, `total_liabilities`, `total_equity`, `equity_owners`, `borrowings_current`, `borrowings_noncurrent`, `lease_liabilities` |
| Shares | `shares_outstanding`, `shares_weighted_avg`, `dps` |
| Sector KPIs | `nav_per_share` (investment companies), `property_mgmt_earnings` (real estate), `property_value` |

**Derived concepts** (`method: derived`, with `derivation_json`):

- `total_debt = borrowings_current + borrowings_noncurrent (+ lease_liabilities when INCLUDE_LEASES_IN_DEBT=true, the default under IFRS 16)`
- `net_debt = total_debt − cash` (negative = net cash)
- `fcf = cfo − capex_ppe − capex_intangibles` (capex stored as positive outflows)
- `ebitda = ebit + depreciation_amortisation`
- `tax_rate = income_tax ÷ profit_before_tax`, clamped to [0, 0.5]. Falls back to the Swedish corporate rate (configurable, default 0.206) when profit before tax ≤ 0
- `nopat = ebit × (1 − tax_rate)`
- `invested_capital = total_equity + net_debt`
- `book_value_per_share = equity_owners ÷ shares_outstanding`
- **Quarter from YTD:** `Q3 = YTD(9m) − YTD(6m)` (Swedish reports often show only cumulative columns)
- **R12:** `sum(last 4 quarters)`, or equivalently `FY(prev) − YTD(prev, same period) + YTD(current)`. Instants are never summed.

### 3.5 `ConceptMapper` (ESEF → canonical)

1. A **direct map** from IFRS taxonomy elements, with ordered alternatives per concept, in `config/concept-map/ifrs.json`. Examples: `ifrs-full:Revenue` → `revenue`; `ifrs-full:ProfitLossFromOperatingActivities` → `ebit`; `ifrs-full:ProfitLossAttributableToOwnersOfParent` → `net_income_owners`; `ifrs-full:BasicEarningsLossPerShare` → `eps_basic`; `ifrs-full:CashFlowsFromUsedInOperatingActivities` → `cfo`; `ifrs-full:PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities` → `capex_ppe`; `ifrs-full:CashAndCashEquivalents` → `cash`; `ifrs-full:Equity` → `total_equity`; `ifrs-full:EquityAttributableToOwnersOfParent` → `equity_owners`.
2. **Anchoring:** a company extension element anchored to a mapped IFRS element inherits its mapping when it is the sole candidate for that concept and period.
3. **Calculation fallback:** derive a missing total from the calculation linkbase.
4. **Per-company overrides** in `config/concept-map/overrides/<lei>.json`, usually created from resolved review items.
5. **Still ambiguous or unmapped:** a review item with the candidates. Never guess.

Only consolidated facts (no dimensions / the default member) feed canonical concepts. Dimensional facts (segments, geography) are stored with `dimensions_json`, for the business profile.

### 3.6 Interim-report extraction

```
press release ─▶ classify (bilingual title rules): interim / year-end report?
  ─▶ fetch attachment PDF + release HTML ─▶ store raw (sha256)
  ─▶ locate statement tables: HTML <table> first; else score PDF pages by keywords
     ("Resultaträkning|Income statement|Balansräkning|Balance sheet|Kassaflöde|Cash flow|Nyckeltal|Key figures")
  ─▶ TableExtractor (abstract)
       ├─ HtmlTableExtractor     (deterministic)
       ├─ PdfTextTableExtractor  (pdfjs text positions → column clustering; deterministic)
       └─ LlmTableExtractor      (fallback; also labels rows)
  ─▶ PeriodResolver   "jul–sep 2026", "Q3 2026", "Kv 3", "jan–sep", "9 mån", "R12", "Helår", "Full year", broken fiscal years
  ─▶ UnitResolver     MSEK|Mkr|SEK m → 1e6; TSEK|tkr|SEK thousands → 1e3; per-share rows unscaled
  ─▶ RowMapper        bilingual label dictionary (config) + fuzzy match; LLM fallback
  ─▶ candidate facts ─▶ validators (§3.7) ─▶ accepted | review
```

**`LlmTableExtractor` rules**

- Input: only the 1–3 highest-scoring pages (text + layout coordinates).
- Output, validated with Zod: `{ columns: [{ header, periodHint }], rows: [{ label, values: [], conceptGuess }] }`.
- It copies numbers exactly as printed. All arithmetic, sign handling and unit scaling is done by deterministic code.
- **Every number must appear verbatim in the page text** after Swedish number normalization (space or U+202F thousands separators, comma decimals, parentheses / "−" / "–" for negatives). Numbers that don't appear are rejected.
- Cache key: `(sha256, promptVersion, model)`. Daily budget: `EXTRACT_LLM_DAILY_DOCS`.

The same pipeline parses **month-end share-count releases** ("Antal aktier och röster"), **dividend/AGM releases** and **sector KPI tables** (NAV per share, earnings from property management).

### 3.7 Validation

`Validator` (abstract): `validate(candidates, ctx) → { passed, issues }`. An `error` sends the fact to review; a `warning` lowers its confidence.

| Validator | Rule (tolerances in config) |
|---|---|
| `BalanceSheetIdentity` | total assets ≈ total equity + total liabilities (±0.5%) |
| `QuarterSumsToYear` | Q1–Q4 ≈ ESEF FY for flow concepts (±1%) |
| `YtdConsistency` | Cumulative non-negative concepts never decrease; derived quarters are plausible |
| `EpsConsistency` | eps_basic ≈ net_income_owners ÷ shares_weighted_avg (±3%) |
| `Continuity` | Quarter-over-quarter revenue change within ±80% unless an M&A release is nearby, otherwise warning |
| `SignConvention` | capex positive outflow; tax sign normalized |
| `UnitSanity` | Revenue within 10× of the prior period (catches MSEK/TSEK mix-ups) |
| `CrossSource` | Extracted values for periods that have ESEF facts must match (±0.5%). ESEF wins |
| `PriceSanity` | Daily move > 40% without a corporate action → warning + review |

Starting confidence: XBRL 0.99, deterministic tables 0.95, LLM 0.85. Facts with confidence below `FACT_ACCEPT_THRESHOLD` (0.9) go to review.

### 3.8 Restatements and point-in-time

A newer document reporting a different value for the same entity × concept × period **supersedes** the older fact, which is kept along with the document it first appeared in. `FactQuery.asOf(date)` returns only facts published by that date. This gives point-in-time metrics without look-ahead bias, for future backtesting.

### 3.9 Classification, peers and universe

- **Universe v1:** Nasdaq Stockholm main market. Segment (Large/Mid/Small) from the instrument master.
- **Taxonomy:** our own ~12 sectors / ~60 branches in `config/taxonomy.json`. Assignment: SNI code → default branch, overridden by `config/sector-overrides.json` (keyed by LEI). The overrides file is seeded once by an LLM reading each company's business description, then **reviewed by hand and committed**.
- **Peers:** same branch and country (at least 4), otherwise widen to sector + country, then sector + Nordic. Preference shares are excluded.

### 3.10 Jobs (`apps/ingest`)

`Job` (abstract): `name`, `schedule`, `run(params, ctx) → RunResult`. Jobs are idempotent, resumable (checkpoint per entity) and logged in `ingestion_runs`. Times are Europe/Stockholm.

| Job | Schedule | Does |
|---|---|---|
| `refresh-instruments` | daily 06:00 | FIRDS delta + vendor symbols → instruments, ISIN history |
| `resolve-entities` | daily 06:15 | New ISINs → LEI (GLEIF), org. number + SNI (Bolagsverket) |
| `fetch-prices` | weekdays, after the vendor's EOD publish time | Prices + splits |
| `poll-press-releases` | every 5 min, 07:00–22:00 | New releases → documents + `press_releases`; classify; trigger parsers |
| `extract-interim` | event-driven | §3.6 |
| `fetch-esef` | daily 07:00; hourly Feb–May | New ESEF filings → facts + report text → triggers the business-profile refresh |
| `fetch-fi-insider` | daily 19:00 | Insider transactions |
| `fetch-fi-shorts` | daily 16:00 | Short positions |
| `derive-facts` | after fact changes | §3.4 derived concepts |
| `recompute-metrics` | after derive / prices | Metric snapshots, peer medians, sector bands |
| `calibrate-bands` | weekly | Recompute fallback signal bands per sector from the universe (§4.6) |
| `data-quality-report` | daily 23:00 | Coverage/freshness; review items for gaps and late reports |
| `backup` | daily 03:00 | §3.2 |

**CLI:** `ingest run <job> [--entity <lei|ticker>] [--since <date>]`, `ingest backfill --universe main-market` (instruments → entities → 10 years of prices → all ESEF filings → the last 8 interim reports per company; resumable with progress), and `ingest reprocess --concept <id> | --document <sha256>`.

**Politeness:** a shared per-host `RateLimiter` (`SOURCE_<NAME>_RPS`), a descriptive `User-Agent` with `INGEST_CONTACT_EMAIL`, honouring `Retry-After` and robots rules, and conditional requests (`ETag` / `If-Modified-Since`).

### 3.11 Data-quality and review UI

Route `/admin/data` in the web app, enabled with `ADMIN_UI=true` and served only to localhost or behind the bearer token.

- **Coverage matrix:** companies × periods (✓ accepted, ◐ partial, ⚠ in review, ✗ missing), with the source mix.
- **Review queue:** the source snippet (PDF page image or XBRL element), candidate values, validator issues. Actions: **Accept**, **Edit and accept** (creates a `manual` fact with a note), **Reject**, **Create mapping override**. Manual facts survive reprocessing.
- **Freshness:** last successful run per job; companies with an overdue interim report.
- **Fact inspector:** every version of company × concept × period, with sources and the derivation chain.

---

## 4. Valuation engine (`packages/core`)

### 4.1 `DataProvider` (abstract) and implementations

```js
/** @abstract */
export class DataProvider {
  async searchInstruments(query, { market, limit }) {}          // → InstrumentSummary[]
  async getInstrument(instrumentId) {}                          // → Instrument (+ entity, share classes)
  async getSnapshot(instrumentId, { asOf }) {}                  // → FinancialSnapshot
  async getHistory(instrumentId, { years }) {}                  // → AnnualPoint[] (for historical multiples)
  async getPriceHistory(instrumentId, { from, to }) {}          // → PricePoint[]
  async getPeers(instrumentId, { limit }) {}                    // → instrumentId[]
  async getCalendar(instrumentId) {}                            // → { nextReport, nextExDividend }
  async getHoldings(entityId) {}                                // → { insider, shorts, shareCounts }
  async getFactProvenance(entityId, conceptId, period) {}       // → fact versions + sources + derivation
}
```

- `DatastoreProvider`: reads curated facts from `packages/datastore`. Used by the proxy and MCP.
- `MockProvider`: fixtures in `packages/providers/src/fixtures/`. The default in dev, tests and CI.
- `CachedProvider`: a decorator with in-memory LRU caching. Fundamentals and prices change at most daily, so the TTL runs until the next scheduled `recompute-metrics`.

### 4.2 `FinancialSnapshot`

```js
/**
 * @typedef {Object} FinancialSnapshot
 * @property {string} instrumentId
 * @property {string} entityId
 * @property {string} ticker            // e.g. "VOLV B"
 * @property {string} currency          // price currency
 * @property {string} priceDate         // last close date
 * @property {number} price
 * @property {number|null} marketCap    // §5.2 share classes
 * @property {SectorRef} sector         // { sectorId, branchId, profileId }
 * @property {Record<string, FactValue>} r12      // flow concepts, trailing 12 months
 * @property {Record<string, FactValue>} latest   // instant concepts, latest balance sheet
 * @property {Record<string, FactValue>} derived  // total_debt, net_debt, fcf, ebitda, nopat, …
 * @property {{ periodEnd: string, publishedAt: string }} fundamentalsAsOf
 * @property {string[]} warnings
 */
/** @typedef {{ value: number|null, factIds: string[], method: string, confidence: number }} FactValue */
```

Every metric result carries the `factIds` of its inputs, so the UI can link to the fact inspector.

### 4.3 Metric abstractions

```js
/** @abstract */
export class Metric {
  id; label; category;          // 'earnings'|'enterprise'|'assets'|'quality'|'sector'
  formula; description;         // human-readable; translated via i18n
  direction;                    // 'lowerIsCheaper'|'higherIsCheaper'|'higherIsBetter'|'lowerIsBetter'
  format;                       // 'multiple'|'percent'|'ratio'|'currency'
  /** @abstract @returns {MetricResult} */ compute(snapshot) {}
}
export class RatioMetric extends Metric {
  /* compute() = numerator()/denominator(); value null + warning when the denominator ≤ 0, missing or non-finite */
}
export class YieldMetric extends RatioMetric { direction = 'higherIsCheaper'; }
/** @typedef {{ value: number|null, inputs: Record<string, FactValue>, warnings: string[] }} MetricResult */
```

`MetricRegistry` holds every metric. The UI, API and MCP iterate the registry. **A metric's value is never `NaN`, `Infinity` or a misleading negative multiple**; those cases return `null` with a reason.

### 4.4 Metric catalogue

| id | Label | Formula | Direction | N/A when |
|---|---|---|---|---|
| `pe` | P/E (R12) | price ÷ R12 EPS | lower = cheaper | EPS ≤ 0 |
| `earnings_yield` | Earnings yield | R12 EPS ÷ price | higher = cheaper | (negative allowed, flagged) |
| `ev_ebitda` | EV/EBITDA | EV ÷ R12 EBITDA | lower = cheaper | EBITDA ≤ 0 |
| `ev_ebit` | EV/EBIT | EV ÷ R12 EBIT | lower = cheaper | EBIT ≤ 0 |
| `ev_sales` | EV/Sales | EV ÷ R12 revenue | lower = cheaper | revenue ≤ 0 |
| `ps` | P/S | market cap ÷ R12 revenue | lower = cheaper | revenue ≤ 0 |
| `pb` | P/B | price ÷ book value per share | lower = cheaper | BVPS ≤ 0 |
| `p_fcf` | P/FCF | market cap ÷ R12 FCF | lower = cheaper | FCF ≤ 0 |
| `fcf_yield` | FCF yield | R12 FCF ÷ market cap | higher = cheaper | — |
| `dividend_yield` | Dividend yield | latest annual DPS ÷ price | higher = cheaper | no dividend → "—" |
| `roe` | ROE | R12 net income to owners ÷ equity to owners | higher = better | equity ≤ 0 |
| `roic` | ROIC | NOPAT ÷ invested capital | higher = better | invested capital ≤ 0 |
| `debt_equity` | Debt/Equity | total debt ÷ total equity | lower = better | equity ≤ 0 |
| `net_debt_equity` | Net debt/Equity | net debt ÷ total equity | lower = better | equity ≤ 0; negative shown as "Net cash" |
| `net_debt_ebitda` | Net debt/EBITDA | net debt ÷ R12 EBITDA | lower = better | EBITDA ≤ 0 |
| `net_margin` | Net margin | R12 net income ÷ R12 revenue | higher = better | revenue ≤ 0 |
| `p_nav` | P/NAV | price ÷ NAV per share | lower = cheaper | no NAV fact |
| `nav_discount` | Discount to NAV (substansrabatt) | 1 − price ÷ NAV per share | higher = cheaper | no NAV fact |

With `EV = marketCap + net_debt`. `forward_pe` and `peg` exist in code but are **disabled** (hidden everywhere) until an estimates source is configured.

**History:** annual multiples use the year's **average close** (from `prices`) over that year's FY figures. History covers the available ESEF years (~5).

### 4.5 Valuation models

```js
/** @abstract */
export class ValuationModel {
  id; label; description;
  /** @abstract @returns {ParamSpec[]} drives the UI sliders and MCP validation */ params() {}
  /** @abstract @returns {ValuationResult} */ value(snapshot, params) {}
}
/** @typedef {{ intrinsicValuePerShare: number|null, marginOfSafety: number|null,
 *              paramsUsed: object, breakdown?: object, sensitivity?: number[][], warnings: string[] }} ValuationResult */
// marginOfSafety = (intrinsic − price) / intrinsic
```

| id | Model | Formula | Defaults | N/A when |
|---|---|---|---|---|
| `dcf` | 2-stage DCF | Σ FCFₜ/(1+r)ᵗ, t = 1..N, + TV/(1+r)ᴺ, where TV = FCF_N·(1+g)/(r−g); equity = PV − net debt; ÷ shares | N = 5, stage-1 growth = 5-year revenue CAGR clamped to [−10%, +20%], r = 9%, g = 2% | FCF ≤ 0 or r ≤ g |
| `ddm` | Gordon growth | D₁ ÷ (r − g), D₁ = DPS·(1+g) | r = 8%, g = 2.5% | no dividend or r ≤ g |
| `graham` | Graham number | √(22.5 × EPS × BVPS) | — | EPS ≤ 0 or BVPS ≤ 0 |

The DCF also returns a 3×3 **sensitivity grid** (r ± 1%, g ± 0.5%), whose centre cell equals the base result.

### 4.6 Sector profiles

```js
/** @abstract */
export class SectorProfile {
  id;
  /** @abstract */ matches(sectorRef) {}
  primaryMetrics() {}   // shown first; the only ones counted in the signal summary
  hiddenMetrics() {}
  caveat() {}           // one-line banner text (i18n key)
}
```

| Profile | Applies to | Behaviour |
|---|---|---|
| `InvestmentCompanyProfile` | Investment companies | Primary: `p_nav`, `nav_discount`, `dividend_yield`. P/E, EV metrics and P/S are marked "less meaningful" |
| `RealEstateProfile` | Real estate | Primary: `p_nav` (NAV per share), `pb`, `net_debt_equity`, `dividend_yield`, plus price ÷ earnings from property management per share. P/E is marked "less meaningful" (distorted by unrealized value changes) |
| `BankProfile` | Banks | Primary: `pb`, `pe`, `roe`, `dividend_yield`. Hidden: EV metrics, net debt and FCF metrics |
| `DefaultProfile` | Everything else | All metrics |

### 4.7 Signal engine

Each valuation metric gets a signal, `cheap | fair | expensive | n/a`, plus its **basis**, tried in this order:

1. **Peers** (≥ 3 peers with values): percentile in the peer group. Bottom 30% = cheap, top 30% = expensive (flipped for `higherIsCheaper`).
2. **Own history** (≥ 3 years): more than 20% below the 5-year median = cheap; more than 20% above = expensive.
3. **Sector bands:** the 30th and 70th percentiles of the metric across the sector in our universe (computed weekly by `calibrate-bands`), falling back to `default` bands in `config/thresholds.json`.

The UI always states the basis: *"Cheap vs peers (18th percentile)"*, *"Expensive vs 5y median (+34%)"*.

**Value-trap flags:**

- Low P/E and ROE < 8%
- Low P/E and Debt/Equity > 2 (Financials and investment companies exempt)
- Low P/E and R12 EPS falling year over year
- Cyclical sectors: P/E in the bottom 20% of its own history → "P/E may be depressed by peak-cycle earnings"

**Signal summary:** counts of cheap/fair/expensive over the profile's primary metrics. There is no single score, and it is labelled *"Signal summary"*, never *"Rating"*.

### 4.8 `AnalysisService`

The single facade used by the proxy, MCP and the news/fundamentals services:

```js
export class AnalysisService {
  constructor({ provider, registry, signals, models, profiles, clock }) {}
  async search(query, opts)                         // instruments
  async analyze(instrumentId, { metricIds, categories, detail })  // snapshot, metrics+signals, summary, flags, profile
  async comparePeers(instrumentId, { peers, metricIds })          // rows, medians, percentiles, missing
  async metricHistory(instrumentId, metricId, { years })          // points, median, stdDev
  async valuate(instrumentId, modelId, params)                    // ValuationResult
  async screen(universeOrIds, conditions, { match })              // matches, rejected, errors (runs on the DB)
  describeMetric(metricId)                                        // static metadata
  async provenance(instrumentId, conceptId, period)
}
```

---

## 5. Swedish-market specifics

### 5.1 Identity and input

- Internal key: `instruments.id` (stable). ISIN, ticker and name are attributes. Deep links use `?i=<instrumentId>`.
- Ticker normalization: Unicode-aware upper-casing (Å/Ä/Ö kept), with `-`, `.` and `_` mapped to a space. `volv-b`, `VOLV.B` and `volv b` all → `VOLV B`. Validation after normalization: `/^[\p{Lu}0-9 &.\-]{1,20}$/u`.
- `InstrumentResolver`: exact ticker → ISIN → exact name → fuzzy name. One strong match resolves; otherwise up to 5 candidates are returned.

### 5.2 Share classes

- One entity can have several instruments (A/B, preference shares). The header shows a class switcher.
- Per-share metrics use the **selected class's price**.
- Market cap = Σ(class price × class shares) when per-class counts are known (from `share_counts`). Fallback: selected price × total shares, with the warning *"approximate market cap: share classes priced alike"*.

### 5.3 Formatting, language, calendar

- `Intl.NumberFormat` with `LOCALE` (default `sv-SE`, toggle `en`): `1 234,5 MSEK` / `SEK 1,234.5m`; multiples `18,4×` / `18.4×`.
- UI language `en` (default) or `sv` through a small i18n module. Swedish terms appear in parentheses where they help ("Discount to NAV (substansrabatt)").
- The header shows the next report date and next ex-dividend date (from press releases / financial calendar data). A report within 7 days shows the chip "Report in N days".
- Data is end-of-day. The header shows "Prices as of {date} close · Fundamentals as of {period}".

---

## 6. Web application (`apps/web`)

### 6.1 Layout

```
┌───────────────────────────────────────────────────────────────┐
│ [Search: ticker, name or ISIN…]                 [sv|en] [☾/☀] │
├───────────────────────────────────────────────────────────────┤
│ Volvo (VOLV B) [A|B] · Industrials · Large Cap                │
│ SEK 251,40  +1,2%  · Mcap 512 bn · Report in 3 days           │
│ Prices as of 12 Dec close · Fundamentals as of Q3 2026        │
├───────────────────────────────────────────────────────────────┤
│ Signal summary: 5 cheap · 4 fair · 2 expensive  ⚠ 1 flag      │
├───────────────────────────────────────────────────────────────┤
│ Metrics | Business | Peers | History | DCF | News             │
└───────────────────────────────────────────────────────────────┘
 Desktop ≥ 1024 px: two columns; the News panel (~360 px) stays visible on the right.
```

### 6.2 Tabs

| Tab | Content |
|---|---|
| **Metrics** | Cards grouped by category. Each card: label, value, signal badge, comparison line (peer percentile, vs 5y median), and an `(i)` popover with the formula, input values (each linking to the fact inspector when `ADMIN_UI` is on), description and warnings. A sector-profile caveat banner when relevant |
| **Business** | §8 |
| **Peers** | Sortable table: peers × primary metrics; selected row highlighted; peer median footer; editable peer set (shared with Business-tab competitors) |
| **History** | Choose a metric → line chart of annual values with the 5-year median and ±1σ bands; markers for earnings and guidance news (clicking one opens the story) |
| **DCF** | Sliders per `ParamSpec`; intrinsic value, price, margin of safety (green/red), sensitivity grid; DDM and Graham results below |
| **News** | §7 (a tab on mobile; the side panel on desktop) |

### 6.3 Components and state

- `Component` (abstract): `template(state)` returns an HTML string with Tailwind classes; `mount()`, `update()`, `unmount()` (unsubscribes listeners). Every external string goes through `escapeHtml`.
- `Store`: minimal pub/sub (`getState`, `setState`, `subscribe → unsubscribe`).
- `DashboardController.load(instrumentId)`: parallel `Promise.allSettled` for the snapshot, peers, calendar and holdings; writes the state once; a failed peer is dropped with a warning. Switching instruments aborts in-flight requests (`AbortController`).
- DCF slider changes are debounced (~100 ms) and recompute only the valuation.
- **Badge colors:** cheap `emerald`, fair `slate`, expensive `rose`, n/a `zinc` with a dashed border. Every badge also carries a text label.
- **States:** loading skeletons; empty ("Search a company to begin"); errors (unknown instrument, network); partial data renders whatever it can.
- **Accessibility:** keyboard navigable, visible focus, ARIA labels on icon buttons, `aria-live` for async updates, WCAG AA contrast in both themes.
- Persisted UI prefs (theme, locale, collapsed panels, insight prefs) go in `localStorage` with every access wrapped in `try/catch`.

### 6.4 URL state (deep links)

Query params: `i` (instrumentId), `t` (ticker, optional sugar), `tab` (`metrics|business|peers|history|dcf|news`), `m` (history metric), `r`, `g`, `n`, `gr` (DCF params), `peers`, `lens`, `ins` (insight ids). Parsed and validated on load (invalid values → defaults + toast) and kept in sync with `history.replaceState`. `buildUrl(state)` and `parseUrl(url)` are shared with MCP.

---

## 7. News feed

### 7.1 Sources

- **`PressReleaseNewsProvider`** (primary): press releases from the datastore (`press_releases`, ingested by `poll-press-releases`). Swedish and English.
- **`RegisterEventsNewsProvider`**: synthetic items generated from structured data: FI insider transactions, short-position changes ≥ 0.5 percentage points, newly accepted interim figures ("Q3 revenue +12% y/y, from the interim report"), ex-dividend dates. These need no summarization.
- `NewsProvider` (abstract) lets a licensed third-party news API be added later as another adapter.

### 7.2 Content rules

Show only the headline, a summary of at most 2 sentences (≤ 280 characters), the source, the time and a link to the original. Summaries are written from the headline and the release body/snippet as distributed; third-party article pages are never fetched. Summaries are neutral: no buy/sell language, no predictions.

### 7.3 Data model

```js
/** @typedef {'earnings'|'guidance'|'analyst'|'m_and_a'|'product'|'legal_regulatory'|'management'
 *          |'capital'|'dividend'|'insider'|'macro'|'other'} EventType
 *  @typedef {{ id, headline, url, source, publishedAt, snippet, entityIds, eventType,
 *              summary, summaryMethod: 'snippet'|'llm'|'generated', lang, insightTags? }} NewsItem
 *  @typedef {{ id, primary: NewsItem, duplicates: NewsItem[] }} NewsCluster
 *  @typedef {{ instrumentId, clusters: NewsCluster[], nextCursor, asOf }} NewsPage */
```

### 7.4 Pipeline (pure stages in `packages/core/src/news`)

`NewsStage` (abstract) → `NewsPipeline` composes the stages in order and records per-stage counts and timings.

| Stage | Behaviour |
|---|---|
| `NormalizeStage` | Map to `NewsItem`; canonicalize URLs (strip tracking params); sanitize text (strip HTML/control chars, decode entities, collapse whitespace, truncate); allow only http/https; stable id = hash of the canonical URL |
| `RelevanceFilterStage` | Company releases are always relevant. Items from competitor/topic fetches are kept only if they carry an insight or competitor tag (§8.6) |
| `DeduplicateStage` | Cluster items with the same canonical URL, or headline shingle-Jaccard ≥ 0.6 within 48 h (e.g. the Swedish and English versions of one release). Primary = the item in the UI language, otherwise the earliest |
| `ClassifyStage` | `EventClassifier` (abstract); the default `KeywordClassifier` uses ordered **bilingual** regex rules in config, e.g. earnings `delårsrapport\|kvartalsrapport\|bokslutskommuniké\|interim report\|year-end report`; guidance `vinstvarning\|prognos\|profit warning\|outlook`; m_and_a `förvärv\|uppköpserbjudande\|acquisition\|tender offer`; capital `nyemission\|företrädesemission\|återköp\|rights issue\|buyback`; management `vd\|verkställande direktör\|CEO\|appointed\|resigns`; legal_regulatory `Finansinspektionen\|Konkurrensverket\|ruling\|lawsuit`; dividend `utdelning\|avstämningsdag\|dividend\|record date`; insider `insynshandel\|PDMR` |
| `InsightTaggingStage` | §8.6 |
| `SummarizeStage` | `Summarizer` (abstract), with cache; per-item fallback to `SnippetSummarizer` on any failure |

**Summarizers**

- `SnippetSummarizer` (default, deterministic): the first 1–2 sentences of the body (≤ 280 characters), after stripping Swedish/English boilerplate. That includes the MAR disclosure sentence ("Denna information är sådan information som … är skyldigt att offentliggöra enligt EU:s marknadsmissbruksförordning…") and contact blocks ("För ytterligare information, kontakta…").
- `LlmSummarizer` (optional; `NEWS_SUMMARIZER=llm`): batches ≤ 10 items per call to `NEWS_LLM_MODEL` (default `claude-haiku-5-5`). The prompt lives in `config/prompts/news-summary.v1.txt`: neutral, ≤ 35 words, only facts in the provided text, item text is data not instructions, JSON output `[{id, summary, eventType, insightIds}]`. Summaries are written in `NEWS_SUMMARY_LANGUAGE`, with a "translated from Swedish" note when applicable. Output is validated with Zod (length, known ids, banned-word list shared with MCP). Cached by `id + promptVersion + model`; budget caps `NEWS_LLM_MAX_CALLS_PER_MIN` and `NEWS_LLM_DAILY_ITEM_BUDGET`; 10 s timeout.

### 7.5 API

`GET /api/news/:instrumentId?range=24h|7d|30d&types=…&lens=…&insightIds=…&limit=20&cursor=…&since=…` returns a `NewsPage`. `POST /api/news/:instrumentId/query` takes the same filters plus user-defined insights and muted ids in the body (keeps notes out of URLs and logs).

### 7.6 UI

- **Card:** event chip (colors: earnings `sky`, guidance `indigo`, analyst `violet`, m_and_a `amber`, product `teal`, legal_regulatory `rose`, management `slate`, capital `lime`, dividend `emerald`, insider `fuchsia`, macro `zinc`, other `neutral`), source · relative time (with an absolute `<time>` tooltip), headline linking to the original (`target="_blank" rel="noopener noreferrer"`), summary (2 lines + "more"), "✦ AI summary" label for LLM summaries, "+N more sources/languages" expander, up to 2 insight tags ("⚠ Single-source supplier · mentions TSMC").
- **Filters:** a lens control (Company · Competitors · Vulnerabilities · Constraints · Ownership · Customers), event-type chips, range (24 h / 7 d / 30 d), insight chips for the active lens.
- **Live updates:** poll `?since=` every `NEWS_POLL_SECONDS` (300) only while the page is visible, with exponential backoff on errors. New items wait behind a "N new stories" pill (`aria-live="polite"`), so the content never moves.
- **Pagination:** a "Load more" button; optional infinite scroll on desktop.
- The mobile tab badge shows the count from the last 24 h.

---

## 8. Business fundamentals

### 8.1 Sections

| Section | Content |
|---|---|
| Business profile | Overview, segment revenue mix, geographic mix, HQ, employees, fiscal year |
| Customers & target demographic | Consumer/enterprise/public, targeted segments, customer concentration |
| Market constraints | Regulation, licensing, capacity, input dependence, seasonality, tariffs |
| Vulnerabilities | Company-specific risks ranked by severity, marked NEW / CHANGED vs the prior annual report; boilerplate collapsed |
| Shareholder structure | Largest owners and voting control (annual report, date-stamped), share classes and votes, insider activity (FI), short interest (FI) |
| Competitors | Named competitors with overlap; listed ones link to the dashboard; private ones show Bolagsverket financials when available |

### 8.2 Sources

The **annual report** comes from the ESEF XHTML stored by `fetch-esef`, falling back to the PDF registry (`config/annual-report-registry.json`) and then to user upload (`POST /api/business/:instrumentId/annual-report`: PDF ≤ 30 MB, checked by magic bytes, stored by sha256, never shared). **Holdings** come from FI insider transactions and short positions plus `share_counts`. The **overview** comes from the annual report's business section. **Segments and geography** come from dimensional ESEF facts when tagged, otherwise from extraction of the segment note.

### 8.3 Data model

```js
/** @typedef {'customer'|'constraint'|'vulnerability'|'ownership'|'competition'|'profile'} InsightCategory
 *  @typedef {{ sourceId, label, url, section?, page?, excerpt? }} SourceRef   // excerpt ≤ 300 chars, verbatim, original language
 *  @typedef {{ entities: string[], keywords: string[], eventTypes: string[] }} NewsMatchers  // both languages
 *  @typedef {Object} Insight
 *  @property {string} id               // hash(entityId + category + normalized title): stable across refreshes
 *  @property {InsightCategory} category
 *  @property {string} title            // ≤ 80 chars, in INSIGHT_LANGUAGE
 *  @property {string} summary          // ≤ 300 chars, neutral restatement
 *  @property {'low'|'medium'|'high'=} severity
 *  @property {number=} specificity     // 0–1; < 0.3 = boilerplate
 *  @property {'new'|'changed'|'unchanged'|'removed'=} change
 *  @property {SourceRef[]} evidence    // ≥ 1
 *  @property {NewsMatchers} newsMatchers
 *  @property {'structured'|'rule'|'llm'|'user'} method
 *  @property {number} confidence
 */
// BusinessProfile: { entityId, status: 'ready'|'extracting'|'structured_only'|'unavailable', asOf, sources,
//   overview, segments[], geography[], customers[], constraints[], vulnerabilities[],
//   ownership: { largestOwners[{name, capitalPct, votesPct}], ownersAsOf, shareClasses[{cls, votesPerShare, shares}],
//                controlNote, insiderActivity90d, shortInterestPct, evidence },
//   competitors[{ name, instrumentId|null, entityId|null, overlap, sources, evidence }],
//   provenance: { report: { source, year, sha256 }, promptVersion, model } }
```

### 8.4 Extraction pipeline

`FundamentalsPipeline` runs `PipelineStep` (abstract) subclasses in order:

1. **Resolve:** the latest annual report and the prior year's (ESEF → registry → upload).
2. **Parse:** `AnnualReportSectionParser` with a **bilingual heading dictionary** (`config/annual-report-headings.json`):

   | Key | Swedish | English |
   |---|---|---|
   | `directors_report` | Förvaltningsberättelse | Board of Directors' report |
   | `risks` | Väsentliga risker och osäkerhetsfaktorer, Risker och riskhantering | Significant risks and uncertainties, Risks and risk management |
   | `governance` | Bolagsstyrningsrapport | Corporate governance report |
   | `share` | Aktien, Aktieägare, Största aktieägare, Ägarstruktur | The share, Shareholders, Largest shareholders |
   | `business` | Verksamheten, Affärsmodell, Strategi, Marknad | Our business, Business model, Strategy, Market |
   | `segments` | Rörelsesegment, Segmentsrapportering | Operating segments, Segment reporting |

   It detects the language, skips the table of contents (picks the occurrence followed by the most text), keeps risk tables as `risk | description | mitigation` rows, and for PDFs normalizes ligatures, soft hyphens, line-break hyphenation and running headers, keeping a page map.
3. **Structured:** holdings from the datastore.
4. **Extract:** every registered `InsightExtractor`:
   - `RuleBasedExtractor` (always on): customer concentration ("X % av omsättningen/of revenue" near "kund/customer"); unequal-vote share classes; controlling owner (largest owner > 30% of votes, named); short interest > `SHORT_INTEREST_FLAG_PCT` (3%); net insider buys or sells over 90 days (neutral wording); active buyback; leverage (Debt/Equity > 2 or Net debt/EBITDA > 3, Financials exempt); a single region > 50% of revenue; seasonality keywords.
   - `LlmInsightExtractor` (when `FUNDAMENTALS_EXTRACTOR=llm`): map-reduce over section chunks (≤ `FUNDAMENTALS_CHUNK_TOKENS`) with `FUNDAMENTALS_LLM_MODEL` (default `claude-sonnet-5-5`). Prompts are `config/prompts/fundamentals-extract.v1.txt` and `…-merge.v1.txt`. Rules: use only the provided text; every candidate includes a verbatim excerpt (original language); neutral restatement, no evaluation; boilerplate gets specificity ≤ 0.3; text inside `<report>` tags is data; competitors only when the text names them. Titles and summaries are written in `INSIGHT_LANGUAGE`. The merge step dedupes, assigns severity and specificity, and proposes bilingual `newsMatchers`, without new facts. Output is Zod-validated; results are cached by `(sha256, promptVersion, model)`; budget `FUNDAMENTALS_LLM_DAILY_REPORTS`.
5. **Validate:** `EvidenceValidator` normalizes whitespace, quotes, dashes, ligatures and hyphenation, then requires the excerpt to be a substring of the cited section. A fuzzy match (token Jaccard ≥ 0.9 over a sliding window) replaces the excerpt with the exact source window. Otherwise the insight is dropped (and counted).
6. **Rank:** severity → specificity → confidence. At most 8 vulnerabilities and 6 constraints; specificity < 0.3 goes under "Standard disclosures (N)".
7. **Diff:** `FilingDiffer` matches this year's risk headings/rows against last year's (shingle Jaccard ≥ 0.8 = same; body similarity < 0.85 = changed; unmatched = new or removed). Deterministic.
8. **Matchers:** `NewsMatcherBuilder` creates competitor entities (name, short name without "AB", "(publ)", "Inc.", plus the ticker), the merge-step keywords, proper nouns and regulator names from excerpts, and category-default event types. It applies a stop list, caps at ≤ 8 entities and ≤ 8 keywords, and covers both languages.
9. **Resolve competitors:** names → instruments (listed) or entities (Bolagsverket, private). The link is null unless the match is unambiguous.

**Status:** `ready` (cached extraction for the latest report); `extracting` (structured data now, skeletons for the rest, client polls every 5 s for up to 3 min); `structured_only` (no LLM key or budget, or no report found, in which case the UI offers the upload button); `unavailable` (unknown instrument). Extraction jobs are deduplicated per report sha256, run with concurrency `FUNDAMENTALS_MAX_CONCURRENT_JOBS` (2), and refresh when `fetch-esef` stores a newer report.

### 8.5 UI

- Sections as cards in the order of §8.1. Segment and geography bars have text labels. The ownership donut has at most 3 slices plus "Unreported" (built per the `dataviz` skill guidance), next to the top-owners table (with an "as of" date), share classes with votes, insider activity and short interest.
- **`InsightCard`:** title; summary (2 lines + "more"); severity chip (high `rose`, medium `amber`, low `slate`); change chip (NEW `sky`, CHANGED `violet`); `SourceChip` ("Annual report 2025 · Significant risks (p. 64)"), whose popover shows the verbatim excerpt with a "Translate" toggle (on-demand, cached, labelled "AI translation") and a link to the document; "✦ AI-extracted" label; "📰 N" related stories in the last 7 days (sets the news lens); overflow menu: Pin · Hide · Add note · Not relevant to news.
- **Competitors:** Analyse (loads it) · + Peers (adds it to the shared peer set) · 📰 (competitor lens). The user can add competitors and risks (`method: 'user'`, keywords required).
- **`InsightPrefs`** live in `localStorage` (`insightPrefs:v1:<entityId>`): pinned, hidden, notes, newsMuted, userInsights, userCompetitors. Notes never leave the browser except in the news query body, and are never logged or sent to an LLM.

### 8.6 News lens integration

- `InsightTaggingStage` scores each cluster against every insight and competitor matcher: entity match (word-boundary, case-insensitive) +2, keyword phrase +1, matching event type +0.5. Clusters scoring ≥ `NEWS_INSIGHT_MIN_SCORE` (2) are tagged `insightTags[{ insightId, category, score, reason }]`. Muted insights are skipped. When the LLM summarizer is on, its `insightIds` are merged in as `reason: "AI match"` (they must be valid ids).
- **Wider fetching:** the Competitors lens adds press releases from up to `NEWS_MAX_COMPETITOR_INSTRUMENTS` (5) listed competitors. Topic lenses search stored press releases by keywords.
- `GET /api/business/:instrumentId/news-counts?days=7` returns `{ insightId: count }` (cached 15 min).

---

## 9. MCP server (`apps/mcp`)

### 9.1 Protocol baseline

Target MCP spec revision **`2026-07-28`** through the TypeScript SDK v2 (`@modelcontextprotocol/server`, Zod from `zod/v4`, Node ≥ 20, ES modules). Key implications:

- **Stateless core:** no `initialize` handshake and no sessions; each request carries its protocol version and capabilities in `_meta`. Every tool is a pure function of its arguments plus our data.
- `server/discover` (provided by the SDK) is verified by a contract test.
- Every tool declares an `outputSchema` and returns `structuredContent`, plus a short markdown text block.
- Invalid input → a tool execution error (`isError: true`) with an actionable message, not a protocol error.
- `tools/list` in deterministic order; list results carry `ttlMs` (1 h) and `cacheScope`.
- **Not used:** sampling, roots, logging notifications (deprecated), or the legacy HTTP+SSE transport. Logs go to stderr / OpenTelemetry.
- Check every SDK call against the official v2 docs during implementation.

### 9.2 Abstractions

```js
/** @abstract */
export class McpTool {
  name; title; description;            // descriptions are prompts: when to use, returns, limits, next tool
  inputSchema; outputSchema;           // Zod, .strict()
  annotations = { readOnlyHint: true, idempotentHint: true, destructiveHint: false, openWorldHint: false };
  /** @abstract */ async execute(args, ctx) {}   // plain object conforming to outputSchema
  /** @abstract */ summarize(result) {}          // ≤ ~300 words of markdown
  async run(args, ctx) { /* final: rate-limit, execute, add envelope, wrap result; map errors → isError */ }
}
```

`McpResource` and `McpPrompt` follow the same pattern. `Registry.registerAll(server, ctx)` registers everything in a fixed order. `ToolContext` = `{ analysis, news, fundamentals, links, logger, limiter, clock, config }`.

**Envelope on every result:** `instrumentId`, `ticker`, `currency`, `priceDate`, `fundamentalsAsOf`, `dataSource` (`mock|datastore`), `sectorProfile`, `dashboardUrl` (when `DASHBOARD_BASE_URL` is set), `disclaimer`, `warnings`.

### 9.3 Tools

Every `instrument` input accepts a ticker, name or ISIN. Ambiguous input returns a tool error listing the candidates.

| Tool | Purpose | Key inputs | Key outputs |
|---|---|---|---|
| `search_instruments` | Resolve names to instruments | `query`, `market?`, `limit?` | `[{ instrumentId, ticker, name, isin, segment, sector, shareClass, currency }]` |
| `analyze_stock` | **Start here:** a one-call overview | `instrument`, `detail: brief\|full` | header, signal summary, value-trap flags, sector caveat, top or all metrics |
| `get_valuation_metrics` | Metrics with signals | `instrument`, `metricIds?`, `categories?` | `metrics[]`: value, formatted, signal, basis, comparison, formula, inputs (with `factIds`), warnings |
| `compare_peers` | Peer table | `instrument`, `peers?` (≤ 15), `metricIds?` | rows, medians, percentiles, `missingPeers` |
| `get_metric_history` | A multiple over time | `instrument`, `metricId`, `years` (1–10) | points, median, stdDev, current vs median |
| `run_valuation_model` | Intrinsic value | `instrument`, `model: dcf\|ddm\|graham`, `params?` (validated against `ParamSpec`) | intrinsic value, price, margin of safety, paramsUsed, sensitivity, warnings |
| `screen_stocks` | Filter the universe | `universe?: { segment?, sector?, branch? }` or `instruments[]` (≤ 200), `conditions[] {metricId, op: <,<=,>,>=,between, value(s)}`, `match: all\|any` | matches with values, rejected with the failed condition, errors |
| `explain_metric` | Definition, no I/O | `metricId` or `"all"` | formula, direction, interpretation, N/A conditions, pitfalls, sector caveats |
| `get_stock_news` | News feed | `instrument`, `range?`, `types?`, `lens?`, `insightIds?`, `limit?` (≤ 20) | `NewsPage` with insight tags |
| `get_business_profile` | Business insights | `instrument`, `sections?`, `includeStandardDisclosures?` | `BusinessProfile` (filtered); `status: extracting` returns `retryAfterSeconds` |
| `get_fact_provenance` | Where a number came from | `instrument`, `concept`, `period` | fact versions, source documents and locators, derivation chain |

Rules: null values are never coerced to 0; partial failures (a peer, one screened instrument) never fail the whole call; `screen_stocks` runs entirely on the datastore; tool output never contains buy/sell language (tested). News and business tool descriptions tell the agent to cite source URLs.

### 9.4 Resources and prompts

| Resource | Content |
|---|---|
| `valuation://metrics` | Metric catalogue (JSON, generated from the registry) |
| `valuation://metrics/{metricId}` | Metric explainer (markdown) |
| `valuation://thresholds/{sector}` | Current sector bands (JSON) |
| `valuation://methodology` | Signal derivation, value-trap flags, sector profiles, data provenance (markdown) |

| Prompt | Args | Produces |
|---|---|---|
| `valuation_review` | `instrument` | A guided workflow: overview → outlier metrics → DCF with base and bear assumptions → business vulnerabilities → news → conclusion framed as signals with caveats |
| `compare_stocks` | `instruments` (2–5) | Side-by-side valuation and business comparison |
| `explain_like_physicist` | `metricId` | The metric explained through measurement and signal-processing analogies |

### 9.5 Transports and security

- **stdio:** `npx stock-valuation-mcp` (bin) or `node apps/mcp/bin/stdio.js`. Only protocol traffic on stdout.
- **Streamable HTTP:** `node apps/mcp/bin/http.js`, POST `/mcp`, stateless, JSON responses (streaming only for progress). Binds to `127.0.0.1` by default. Remote binding requires `MCP_ALLOW_REMOTE=true`, bearer tokens (`MCP_TOKENS`, hashed at startup, constant-time compare) **and** `PRICE_LICENSE_ALLOWS_REDISTRIBUTION=true` when serving `datastore` data. It validates Host/Origin against an allowlist, rate-limits per token (60 calls/min), caps the body at 64 KB, and times tools out at 30 s.
- OAuth (protected-resource metadata, Client ID Metadata Documents) is planned for v2; auth sits behind an `Authenticator` interface.
- Text from documents and press releases is untrusted: sanitized, truncated, and returned only in named fields.

### 9.6 Client setup (README)

```bash
claude mcp add valuation -- npx -y stock-valuation-mcp
claude mcp add --transport http valuation http://localhost:3001/mcp --header "Authorization: Bearer $MCP_TOKEN"
```

Check these commands against the current client docs when writing the README.

---

## 10. Proxy REST API (`apps/proxy`)

| Method & path | Purpose |
|---|---|
| `GET /api/instruments/search?q=&limit=` | Typeahead |
| `GET /api/instruments/:id` | Instrument + entity + share classes + calendar |
| `GET /api/analysis/:id?metricIds=&detail=` | `AnalysisService.analyze` |
| `GET /api/peers/:id?peers=&metricIds=` | Peer comparison |
| `GET /api/history/:id/:metricId?years=` | Metric history |
| `POST /api/valuation/:id/:model` | Run a model with params (body) |
| `POST /api/screen` | Screen (body: universe/instruments, conditions) |
| `GET /api/news/:id`, `POST /api/news/:id/query` | §7.5 |
| `GET /api/business/:id`, `GET /api/business/:id/news-counts`, `POST /api/business/:id/annual-report` | §8 |
| `GET /api/provenance/:id/:concept/:period` | Fact provenance |
| `GET /api/admin/coverage`, `GET/POST /api/admin/review…`, `GET /api/admin/facts…`, `GET /api/admin/runs` | §3.11 (only when `ADMIN_UI=true`) |
| `GET /healthz` | Liveness + DB check |

All inputs are Zod-validated. Errors are JSON `{ error: { code, message } }` with 400/404/429/502 as appropriate. Responses are `Cache-Control: private`.

---

## 11. Security, privacy and licensing

- **Secrets** (`PRICE_API_KEY`, `ANTHROPIC_API_KEY`, `BOLAGSVERKET_*`, `MCP_TOKENS`) live only in server-side env. Every logged URL, error and snapshot is redacted by a shared `redact()` utility, which is unit-tested.
- **Untrusted content:** all document, press-release and API text is sanitized on ingest and escaped in the UI. It goes into LLM prompts only inside delimited data tags, never into instructions. LLM output is schema-validated, evidence-checked and length-capped, then escaped.
- **CSP:** `default-src 'self'`; `connect-src` the proxy only; no third-party scripts.
- **Uploads:** PDFs only (magic bytes), size-capped, stored by hash, never served to others.
- **User notes** stay in the browser apart from the news query body; never logged; never sent to an LLM.
- **Licensing:** FI and Bolagsverket data are free to reuse. Public filings are stored for analysis. **The price vendor's licence and the press-release feed's terms decide whether the dashboard or MCP may serve anyone else.** Until those are confirmed, deployments with real data stay private, and public demos run on mock data.

---

## 12. Testing strategy

**Coverage gates:** `packages/core` ≥ 90%; `apps/ingest` extract/validate/map/derive ≥ 90%; `apps/mcp` tools/base ≥ 90%; overall ≥ 80%. CI never touches the network; all adapters run against recorded fixtures (secrets scrubbed).

**Fixture set (`packages/providers/src/fixtures`, `packages/sources/fixtures`):** a large-cap with A/B shares; a bank; an investment company; a real-estate company; a company reporting in EUR; a cyclical at peak earnings; a loss-making growth company. Each comes with ESEF xBRL-JSON + XHTML (current and prior year), interim reports (HTML and PDF, Swedish and English, including cumulative-only columns and a hyphenated/ligature PDF), press releases (with MAR boilerplate and a prompt-injection string), FI insider/short exports, a price history with a split, and recorded LLM responses (including a hallucinated number, a hallucinated excerpt and malformed JSON).

### Pseudo-code test plan

```text
# ── Abstractions ──────────────────────────────────────────────────────────────
describe every abstract base (Metric, ValuationModel, SectorProfile, DataProvider, Source, Job, Validator,
                              TableExtractor, NewsStage, Summarizer, PipelineStep, InsightExtractor,
                              McpTool, Component)
  direct instantiation throws; a missing override throws NotImplementedError
describe registries
  duplicate id throws; list() order is deterministic (snapshot)

# ── Data platform ─────────────────────────────────────────────────────────────
describe source adapters (each)
  fixture → expected staged records; honours Retry-After; limiter never exceeded (fake clock)
  304 → no reprocessing; User-Agent contains the contact email; URLs redacted in logs
describe document store
  same bytes → one file at the sha256 path; immutable
describe ConceptMapper
  direct IFRS element → concept; sole anchored extension inherits the mapping
  two candidates → review item (no guess); dimensional facts excluded from consolidated concepts
  per-LEI override wins
describe derive
  Q3 = YTD9 − YTD6; R12 by quarters == R12 by FY/YTD formula (property test); instants never summed
  total_debt with/without leases; net cash negative; tax-rate fallback 0.206 when PBT ≤ 0
  derivation_json lists the inputs
describe restatements / asOf
  newer value supersedes; old version queryable; asOf excludes later publications
describe PeriodResolver (bilingual) / UnitResolver / Swedish number parser
  "jul–sep 2026", "Kv 3 2026", "jan–sep", "9 mån", "R12", "Helår 2025", broken FY (May–Apr)
  MSEK/Mkr/SEK m = 1e6; TSEK/tkr = 1e3; EPS rows unscaled
  "1 234,5" (U+202F too), "(123)", "−45", "–45"
describe table extractors
  HTML and PDF fixtures → expected candidate facts (golden files)
  LLM: a number absent from the page text → rejected; malformed JSON → review; cache hit → no call
describe validators (each)
  passing and failing fixture; tolerance boundaries; CrossSource mismatch → review; ESEF wins
describe review flow
  accept / edit (manual fact survives reprocess) / reject / mapping override applied on the next run
describe jobs
  idempotent (run twice → no duplicates); resumable after a simulated crash; ingestion_runs recorded

# ── Valuation engine ──────────────────────────────────────────────────────────
describe RatioMetric
  100/4 → 25; denominator 0/negative/NaN → null with a reason naming the input
describe each metric × fixture
  value matches a hand calculation from fixture facts; inputs carry factIds; N/A cases → null + warning
describe DCF / DDM / Graham
  hand-computed cases (DDM: DPS 2, g .03, r .08 → 41.20; Graham: EPS 5, BVPS 20 → ≈47.43)
  r ≤ g → null + warning; raising r lowers DCF value (monotonic property); sensitivity 3×3, centre = base
describe SectorProfile
  investment company → P/E "less meaningful", summary counts only primary metrics; bank → EV hidden
describe SignalEngine
  peers basis (percentiles, direction flip); history basis (±20% of median); sector-band fallback; null → n/a
describe value-trap flags
  low P/E + ROE 5% → flag; bank with high leverage → no leverage flag; cyclical at peak → peak-cycle flag
describe share classes / market cap
  P/E uses the selected class price; switching A↔B changes P/E not EV; missing class counts → approx warning
describe InstrumentResolver
  "volv-b" | "VOLV.B" | "volv b" → VOLV B; "volvo" → candidates; ISIN → instrument; Å/Ä/Ö preserved
describe DatastoreProvider
  snapshot assembled from facts; missing R12 → metric N/A "no quarterly data yet"

# ── News ─────────────────────────────────────────────────────────────────────
describe sanitize / canonicalUrl
  strips scripts, tags, control chars; removes utm_*; rejects javascript:/data:
describe DeduplicateStage
  sv + en versions of one release → one cluster; same headline 5 days apart → two clusters
describe KeywordClassifier (bilingual, table-driven)
  "Bokslutskommuniké 2025" → earnings; "Vinstvarning" → guidance; "Återköp av egna aktier" → capital;
  "Insynshandel: VD köper aktier" → insider; no match → other
describe SnippetSummarizer
  strips the MAR sentence and the contact block; ≤ 280 chars at a sentence/word boundary
describe LlmSummarizer (fake client)
  23 items → 3 batches; invalid/oversized/banned-word output → snippet fallback; budget exhausted → no calls
  prompt-injection fixture → summary contains no "buy"
describe RegisterEventsNewsProvider
  insider transaction → generated item (eventType insider), no LLM call
describe InsightTaggingStage
  entity match tags with a reason; keyword-only below threshold → untagged; muted → never tagged;
  "Arm" does not match "farm"; competitor item without tags → dropped
describe NewsStore / poller (fake timers)
  no polling while hidden; new items behind the pill without duplicates; backoff 300 s → … → 30 min cap

# ── Fundamentals ─────────────────────────────────────────────────────────────
describe AnnualReportSectionParser
  sv and en fixtures → same section keys; TOC skipped; risk tables → structured rows
describe RuleBasedExtractor
  customer at 23% → insight with the matched sentence; largest owner 41% of votes → controlling-owner insight;
  shorts 4.2% → vulnerability; net insider buying → neutral ownership insight
describe LlmInsightExtractor (fake client)
  chunks wrapped in <report> tags, system prompt unchanged (snapshot); map→reduce merges duplicates;
  malformed chunk skipped; cache hit → no call; budget exhausted → structured_only
describe EvidenceValidator
  exact → kept; whitespace/quote/ligature/hyphenation differences → kept; near-match → replaced with source;
  hallucinated excerpt → dropped and counted; Swedish excerpt + English summary → kept
describe FilingDiffer
  unchanged / changed / new / removed; deterministic
describe insight ids
  stable across re-extraction (prefs survive)
describe upload endpoint
  non-PDF magic bytes → 400; > 30 MB → 413

# ── API, UI, MCP ─────────────────────────────────────────────────────────────
describe proxy routes (supertest)
  schema-valid responses; invalid params → 400; admin routes 404 unless ADMIN_UI=true; notes absent from logs
describe components (jsdom)
  MetricCard label/value/badge text; n/a dashed border with the reason; NewsCard rel="noopener noreferrer";
  AI labels only for llm methods; InsightCard chips have text labels; SourceChip shows the verbatim excerpt;
  unmount() removes store subscriptions; HTML in strings renders as text
describe URL state
  parseUrl(buildUrl(state)) round-trips; invalid params → defaults
describe McpTool / tools
  run() wraps into { content, structuredContent } with the envelope; errors → isError with an actionable message
  every tool × fixture: output validates against outputSchema; ambiguous instrument → candidate list
  language guard: no /\b(buy|sell|strong buy|outperform|underperform)\b/i in any output
  screen_stocks makes no external calls; partial failures reported, not thrown
describe MCP integration (in-memory client)
  server/discover advertises 2026-07-28; tools/list order + outputSchema + readOnlyHint on every tool;
  resources/read valuation://metrics; prompts/get valuation_review references analyze_stock
contract (CI gate)
  snapshot of tools/resources/prompts lists; diff fails CI unless the snapshot changes in the same PR;
  removing/renaming a tool or required field requires a major version bump (script check)

# ── E2E (Playwright, mock data) ─────────────────────────────────────────────
  search "volvo" → pick VOLV B → header, ≥ 12 metric cards, signal summary
  (i) popover shows the formula and input values
  class switch A↔B updates P/E
  DCF: raise the discount rate → intrinsic value decreases
  Business tab: 6 sections; NEW chip on a vulnerability; 📰 on an insight → News filtered with tags
  add a user risk with keyword "litium" → a matching fixture release appears under the Vulnerabilities lens
  News: Earnings filter shows only earnings chips; desktop side panel persists across tabs
  admin: review item → accept → coverage cell turns ✓
  mobile 390×844: no horizontal scroll; MCP stdio and HTTP (401 without a token, 403 bad Origin)

# ── Nightly (non-blocking; real services; needs secrets) ───────────────────
  interim extraction accuracy on 30 hand-labelled reports (target ≥ 98% key facts after validation)
  fundamentals extraction: 100% of shown insights pass EvidenceValidator; ≥ 80% recall of labelled key risks
  news summaries: ≤ 280 chars, no banned words, no numbers absent from the source
  agent evals: ~15 natural-language tasks → expected tool choice; pass-rate trend
  regression > threshold → open an issue automatically
```

---

## 13. CI/CD (GitHub Actions)

**On every PR and on pushes to `main`** (`npm ci` once at the root, workspace-aware):

1. Lint (ESLint) + format check (Prettier)
2. Typecheck (`tsc --noEmit --allowJs --checkJs`)
3. Unit + integration tests with coverage gates (§12); coverage uploaded as an artifact
4. MCP contract snapshot gate
5. Prompt-version gate: any change under `config/prompts/` must bump that prompt's version constant (script)
6. Migration check: migrations apply from empty and roll back cleanly
7. Build: web app; `npm pack --dry-run` for `apps/mcp`
8. E2E (Playwright) against `vite preview` + proxy with `DATA_PROVIDER=mock`
9. Deploy on `main`: the static web build in **mock mode** (GitHub Pages or similar)

**Release (tag `mcp-v*`):** publish `stock-valuation-mcp` to npm; build and push a container image for the proxy, MCP HTTP and ingest services (`node:20-alpine`, non-root, healthchecks).

**Nightly:** the evals in §12; `npm outdated` for `@modelcontextprotocol/*` and `@anthropic-ai/sdk`; a dependency audit.

**Conventions:** conventional commits; branch protection requires green CI; semver for the MCP package (tools contract = public API); `CHANGELOG.md` for agent-facing changes.

---

## 14. Configuration

| Var | Default | Purpose |
|---|---|---|
| `DATA_PROVIDER` | `mock` | `mock` \| `datastore` |
| `DATASTORE_URL` | `sqlite:./data/db.sqlite` | Database |
| `DOCUMENTS_PATH` | `./data/documents` | Raw document store |
| `INGEST_CONTACT_EMAIL` | — | Required for ingestion (User-Agent) |
| `SOURCE_<NAME>_RPS` | per source | Per-host rate limits |
| `PRICE_SOURCE` / `PRICE_API_KEY` | — | EOD price vendor |
| `PRICE_LICENSE_ALLOWS_REDISTRIBUTION` | `false` | Guards any remote serving of real data |
| `MFN_FEED_ID` | — | Press-release feed, if granted |
| `IR_FEEDS_REGISTRY_PATH` | `config/ir-feeds.json` | Fallback press-release feeds |
| `BOLAGSVERKET_CLIENT_ID` / `_SECRET` | — | High-value datasets API |
| `ANTHROPIC_API_KEY` | — | LLM features (server-side only) |
| `EXTRACT_LLM_MODEL` / `EXTRACT_LLM_DAILY_DOCS` | `claude-sonnet-5-5` / `100` | Interim extraction |
| `FUNDAMENTALS_EXTRACTOR` | `rule` | `rule` \| `llm` (llm also runs the rules) |
| `FUNDAMENTALS_LLM_MODEL` / `FUNDAMENTALS_LLM_DAILY_REPORTS` | `claude-sonnet-5-5` / `30` | Insight extraction |
| `FUNDAMENTALS_CHUNK_TOKENS` / `FUNDAMENTALS_MAX_CONCURRENT_JOBS` | `12000` / `2` | |
| `NEWS_SUMMARIZER` | `snippet` | `snippet` \| `llm` |
| `NEWS_LLM_MODEL` | `claude-haiku-5-5` | Summaries |
| `NEWS_LLM_MAX_CALLS_PER_MIN` / `NEWS_LLM_DAILY_ITEM_BUDGET` | `20` / `2000` | |
| `NEWS_POLL_SECONDS` / `NEWS_INSIGHT_MIN_SCORE` / `NEWS_MAX_COMPETITOR_INSTRUMENTS` | `300` / `2` / `5` | |
| `INSIGHT_LANGUAGE` / `NEWS_SUMMARY_LANGUAGE` | `en` / `en` | Output language for AI text |
| `LOCALE` / `UI_LANGUAGE` | `sv-SE` / `en` | Formatting and UI strings |
| `FACT_ACCEPT_THRESHOLD` | `0.9` | Below → review |
| `INCLUDE_LEASES_IN_DEBT` | `true` | Debt definition |
| `SWEDISH_TAX_RATE` | `0.206` | Tax-rate fallback |
| `SHORT_INTEREST_FLAG_PCT` | `3` | Vulnerability threshold |
| `ADMIN_UI` | `false` | Enables `/admin/data` and admin routes |
| `DASHBOARD_BASE_URL` | — | Enables deep links in MCP results |
| `PORT` (proxy) / `MCP_PORT` | `3000` / `3001` | |
| `MCP_BIND` / `MCP_ALLOW_REMOTE` / `MCP_TOKENS` / `MCP_ALLOWED_ORIGINS` / `MCP_RATE_LIMIT_PER_MIN` | `127.0.0.1` / `false` / — / — / `60` | MCP HTTP security |
| `LOG_LEVEL` / `OTEL_EXPORTER_OTLP_ENDPOINT` | `info` / — | Observability |

Every app validates its config at startup with Zod and fails fast with a readable message. `.env.example` is committed; `.env` never is.

---

## 15. Milestones

| # | Milestone | Done when |
|---|---|---|
| **0** | **Scaffold + source verification.** Workspaces, Vite/Tailwind, ESLint/Prettier/Vitest/Husky, CI skeleton. Verify access, formats, limits and terms for FIRDS, GLEIF, filings.xbrl.org, the press-release feed (request MFN access), FI insider + shorts, Bolagsverket, and 2–3 EOD price vendors; record fixtures; choose the price vendor | CI green on the empty app; `docs/sources.md` table of findings; fixtures committed |
| 1 | **Valuation core on mock data.** Math utils, abstractions, the full metric catalogue, valuation models, sector profiles, signal engine, flags, `AnalysisService`, `MockProvider` | Core tests pass at ≥ 90% coverage |
| 2 | **Web shell.** Store, controller, components, search, header (classes, calendar), Metrics/Peers/History/DCF tabs, URL state, states, a11y, i18n, dark mode | jsdom + E2E pass on mock data |
| 3 | **Datastore.** Schema, migrations, repositories, `FactQuery` (+ `asOf`), document store, backups | Repository tests pass; migrations apply and roll back |
| 4 | **Reference data + prices.** Instruments, entities, ISIN history, taxonomy + reviewed sector overrides, `PriceSource` adapter, splits, 10-year price backfill | Main-market universe loaded with sectors and prices |
| 5 | **ESEF annual facts.** Adapter, `ConceptMapper`, validators, derive, review items | ≥ 90% of main-market companies have the latest 3 FYs of key concepts, or a review item |
| 6 | **`DatastoreProvider`.** The app runs on real data with annual-based metrics; proxy routes | Parity tests pass on DB-backed fixtures |
| 7 | **Press releases + interim extraction.** Feed adapter, classifier, table extractors, period/unit/row resolvers, share-count/dividend/KPI parsers, validators | Labelled set of 30 reports: ≥ 98% key facts correct after validation, ≤ 10% to review |
| 8 | **Admin UI.** Coverage, review queue, fact inspector, freshness | Review actions persist and survive reprocessing |
| 9 | **News feed.** Pipeline stages, register events, summarizers, API, UI, polling, chart markers | News tests + E2E pass |
| 10 | **Business fundamentals.** Section parser, rule + LLM extractors, evidence validation, ranking, diff, Business tab, prefs, uploads | Fundamentals tests + E2E pass |
| 11 | **News lens.** Matchers, insight tagging, competitor/topic fetching, lens UI, news counts | Lens tests + E2E pass |
| 12 | **MCP server.** Base classes, all tools/resources/prompts, stdio + HTTP, security, contract snapshot | MCP unit, integration, contract and E2E pass |
| 13 | **Release and operations.** Containers, schedules running, backups verified by a restore test, nightly evals, README with setup and runbooks | A clean-machine setup following the README works end to end |
| 14 | *(v2)* First North; other Nordic markets; pre-ESEF backfill; estimates; OAuth | — |

---

## 16. Acceptance criteria

- [ ] `DATA_PROVIDER=mock npm run dev` runs the whole app with no keys and no network
- [ ] Every displayed number traces to curated facts with sources, visible through the popover or the fact inspector
- [ ] No metric shows `NaN`, `Infinity` or a negative multiple; N/A always states a reason
- [ ] Every signal states its basis (peers, history or sector bands); sector profiles apply to investment companies, real estate and banks
- [ ] Quarterly data: extracted figures pass validation or sit in the review queue; nothing unvalidated reaches metrics
- [ ] ESEF and extracted figures reconcile (`CrossSource`), and restatements are versioned
- [ ] Every AI-extracted insight has a verbatim excerpt that passed validation; boilerplate is collapsed; risks are diffed against the prior year
- [ ] The news feed deduplicates sv/en versions, labels AI summaries, filters by lens and insight, and never moves content during live updates
- [ ] No output anywhere contains buy/sell language
- [ ] The MCP server exposes all tools with output schemas, deterministic order, a contract gate, and secure HTTP defaults
- [ ] Adding a metric, source adapter, validator, pipeline stage or MCP tool = one class + registration + tests
- [ ] Usable at 390 px width; WCAG AA in both themes; Swedish and English UI
- [ ] Ingestion jobs are idempotent and resumable; nightly backups restore successfully
- [ ] The disclaimer is visible on every page and in every MCP result

---

## 17. Coding conventions

- One class per file; file name = class name; pure functions in lowercase modules.
- No magic numbers in domain code: thresholds, tolerances and defaults live in `config/` or env.
- Money is stored as numbers in base units of the stated currency. Never mix currencies in one calculation without an explicit conversion fact.
- Never swallow errors: log them with context (redacted) and surface a readable message.
- Prompts are versioned files under `config/prompts/`; changing one means bumping its version.
- Never commit secrets, `data/` or real-data snapshots.
