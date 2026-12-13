# Trading Floor — Stock Valuation Dashboard

A single-page dashboard for **stocks listed in Sweden**. It takes a ticker (e.g. `VOLV B`) and shows
whether the stock looks undervalued, fairly valued or overvalued on standard valuation metrics, compared
with its sector peers and its own history. A watchlist tracks a handful of stocks.

> **For educational purposes only. Not financial advice.**

The full build spec lives in [`.claude/SPEC.md`](.claude/SPEC.md); §0 records the Swedish-market and
Börsdata amendments.

## Status

| Milestone                                                   | State                                  |
| ----------------------------------------------------------- | -------------------------------------- |
| 0 · Scaffold (Vite, Tailwind, ESLint, Prettier, Vitest, CI) | Done                                   |
| 1 · Domain core (metrics, registry)                         | Pending                                |
| 2 · Data layer (providers, fixtures, normalize)             | Done (controller tests come with M3)   |
| 3 · UI shell (incl. watchlist panel)                        | Pending                                |
| 4 · Signals                                                 | Pending                                |
| 5 · Valuation (DCF / DDM / Graham)                          | Pending                                |
| 6 · Live data (Börsdata proxy)                              | Proxy + HttpProvider done; E2E pending |
| 7 · Polish                                                  | Pending                                |

## Getting started

Requires Node 20.12+.

```sh
npm install
npm run dev          # http://localhost:5173 — runs on mock data, no API key needed
```

Mock mode uses **fictional** companies (`NVRK B`, `FJBK A`, `MOLN`, `STAL B` and their peers), so the
app never shows invented numbers under a real company's name.

## Live data (Börsdata)

Real data comes from the [Börsdata API](https://borsdata.se/en/info/api/api_page) through a local proxy,
so the key never reaches the browser.

1. You need a Börsdata **Pro+** membership. Apply for an API key on
   [My Page → API](https://borsdata.se/en/mypage/api).
2. `cp .env.example .env`, then set `API_KEY=...`.
3. Check the data: `npm run data:check -- "VOLV B" "SEB A"`. Compare price, market cap and P/E with the
   company's page on borsdata.se.
4. Run the proxy and the app against it:
   ```sh
   npm run dev:server                        # http://localhost:8787/api/health
   VITE_DATA_PROVIDER=http npm run dev
   ```

Börsdata's terms allow **non-commercial use only** and forbid redistributing its data. Don't commit
responses (`.cache/` is gitignored) and don't deploy the live mode publicly.

What Börsdata doesn't provide: analyst estimates (Forward P/E shows N/A, and the DCF uses historical EPS
growth, labelled as such) and gross debt (derived as net debt + cash). Prices are end of day; Börsdata
updates nightly, so responses are cached in memory and on disk (instruments 24 h, reports 12 h, prices
5 min). A typical day uses a few dozen of the roughly 10K daily calls Börsdata allows.

## Scripts

| Script                      | What it does                                                  |
| --------------------------- | ------------------------------------------------------------- |
| `npm run dev`               | Vite dev server (proxies `/api` to port 8787)                 |
| `npm run dev:server`        | API proxy on port 8787 (reads `.env`)                         |
| `npm run data:check -- T…`  | Print normalized live data for tickers (`--json`, `--record`) |
| `npm run fixtures:generate` | Regenerate the fictional mock fixtures                        |
| `npm run build`             | Production build to `dist/`                                   |
| `npm run preview`           | Serve the production build                                    |
| `npm run lint`              | ESLint                                                        |
| `npm run format`            | Prettier (write)                                              |
| `npm run format:check`      | Prettier (check only)                                         |
| `npm run typecheck`         | `tsc` over the JSDoc types (`jsconfig.json`)                  |
| `npm test`                  | Vitest unit tests                                             |
| `npm run test:coverage`     | Unit tests with coverage gates (≥ 90% domain, ≥ 80% total)    |
| `npm run test:e2e`          | Playwright against `vite preview` in mock mode                |

## Data architecture

```
browser                                   server (npm run dev:server)
───────                                   ───────────────────────────
CachedProvider (memory + localStorage)    Hono app  /api/:resource/:ticker, /api/quotes, /api/search
  └─ MockProvider  (fixtures)               └─ UpstreamProvider (abstract)
  └─ HttpProvider ──── /api ───────────────────└─ BorsdataProvider ─ TtlCache (memory + .cache/)
loadSnapshot → normalize → FinancialSnapshot        └─ BorsdataClient (authKey, 90 req/10 s, 429 retry)
```

Adding another upstream = a new folder in `server/providers/` plus one registry entry in
`server/providers/index.js`. No frontend changes.

## CI/CD

`.github/workflows/ci.yml` runs lint, format check, type check, unit tests with coverage, build and E2E on
every pull request and push to `main`, always on mock data. Pushes to `main` then deploy the static build
(mock mode) to GitHub Pages. To enable it, set Pages to **Source: GitHub Actions** in the repo settings.
