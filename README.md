# Trading Floor: Nordic Stock Valuation Dashboard

A personal analysis dashboard for **Swedish (later Nordic) listed stocks**. For one company it answers three questions:

1. **Is it cheap or expensive?** Valuation metrics against peers and the company's own history, plus intrinsic-value models.
2. **What kind of business is it, and what could hurt it?** A sourced business profile.
3. **What's happening?** A news feed of press releases and register events.

All data lives in our own database, built from primary sources (ESEF filings, interim reports, Finansinspektionen registers, press releases). End-of-day prices are crawled from Avanza and press releases from MFN's public pages, politely and within each site's robots.txt (see the decisions in `docs/sources.md`). Nothing is purchased. AI agents use the same engine through an MCP server.

The initial watchlist is **Volvo B, Ericsson B and Saab B** ([`config/watchlist.json`](config/watchlist.json)).

Crawled data is for private, single-user use: keep deployments with real data private.

> **For educational purposes only. Not financial advice.**

The single source of truth is [`.claude/stock-dashboard-master-spec.md`](.claude/stock-dashboard-master-spec.md). Verified facts about every external source are in [`docs/sources.md`](docs/sources.md).

## Status

| #   | Milestone                                  | State   |
| --- | ------------------------------------------ | ------- |
| 0   | Scaffold + source verification             | Done    |
| 1   | Valuation core on mock data                | Done    |
| 2   | Web shell                                  | Next    |
| 3   | Datastore                                  | Planned |
| 4   | Reference data + prices                    | Planned |
| 5   | ESEF annual facts                          | Planned |
| 6   | `DatastoreProvider` (real data in the app) | Planned |
| 7   | Press releases + interim extraction        | Planned |
| 8   | Admin UI                                   | Planned |
| 9   | News feed                                  | Planned |
| 10  | Business fundamentals                      | Planned |
| 11  | News lens                                  | Planned |
| 12  | MCP server                                 | Planned |
| 13  | Release and operations                     | Planned |

## Getting started

Requires Node 20+.

```sh
npm install
npm run dev                      # web on http://localhost:5173 + proxy on http://localhost:3000, mock data, no keys
npm run analyze -- "VOLV B"      # the valuation engine in the terminal (try "ERIC B", "SAAB B", volvo)
```

### Mock data

`MockProvider` serves fixtures from `packages/providers/src/fixtures/`:

- **Volvo (A and B), Ericsson B and Saab B use real figures** from their ESEF annual reports FY2022–FY2025 (filings.xbrl.org) and yearly average closes (Avanza). R12 equals FY2025 until quarterly extraction exists (Milestone 7). Known gaps are stated in the output: D&A isn't tagged at group level (so EBITDA metrics are N/A), shares outstanding are derived as net income ÷ EPS, Saab's pre-2024 per-share figures are split-adjusted, and Volvo's consolidated debt includes Volvo Financial Services funding.
- **Everything else is fictional** (a machinery peer group, a bank, an investment company, a real-estate company, a EUR reporter, a steel cyclical at peak earnings and a loss-making software company), clearly labelled, to exercise every code path. Real companies are never compared against fictional peers; they get signals from their own history and sector bands.

Rebuild the fixtures with `npm run build:fixtures -w packages/providers`.

## Repository layout (npm workspaces)

```
packages/core        pure domain logic (no network, DB, filesystem, DOM or Date.now(); enforced by ESLint)
packages/datastore   SQLite schema, migrations, repositories, FactQuery
packages/sources     external source adapters + recorded fixtures (all ingestion network I/O)
packages/providers   DataProvider implementations (Mock, Datastore, Cached) + fixtures
apps/web             Vite + Tailwind single-page app
apps/proxy           REST API for the web app (Hono); hosts LLM-backed services
apps/ingest          scheduler, jobs, extraction, validation, review, CLI (`npm run ingest -- help`)
apps/mcp             MCP server, published as `stock-valuation-mcp`
config/              taxonomy, concept maps, feed registries, versioned prompts
docs/                sources.md, metric definitions, runbooks
data/                gitignored: database, raw documents, backups, uploads
```

## Scripts

| Script                  | What it does                                                      |
| ----------------------- | ----------------------------------------------------------------- |
| `npm run dev`           | Web app + proxy together                                          |
| `npm run dev:web`       | Web app only (Vite)                                               |
| `npm run dev:proxy`     | Proxy only (port 3000)                                            |
| `npm run ingest -- …`   | Ingest CLI (`help`, `jobs`, `run <job>`, `backfill`, `reprocess`) |
| `npm run analyze -- …`  | Analyse an instrument on mock data (`--json` for raw output)      |
| `npm run build`         | Production build of the web app (`apps/web/dist/`)                |
| `npm run lint`          | ESLint                                                            |
| `npm run format`        | Prettier (write); `format:check` only checks                      |
| `npm run typecheck`     | `tsc` over the JSDoc types                                        |
| `npm test`              | Vitest unit + integration tests                                   |
| `npm run test:coverage` | Tests with coverage gates (core ≥ 90%, overall ≥ 80%)             |
| `npm run test:e2e`      | Playwright against the built web app, desktop + 390 px mobile     |
| `npm run pack:mcp`      | `npm pack --dry-run` for the MCP package                          |

## Configuration

Copy `.env.example` to `.env`. Every variable from spec §14 is listed there with its default. The defaults run everything on mock data. Each app validates its configuration at startup and exits with a readable list of problems. Secrets live only in server-side environment variables; `.env` is never committed.

## CI/CD

`.github/workflows/ci.yml` runs on every pull request and push to `main`: lint, format check, type check, tests with coverage gates, web build, MCP pack dry run, and E2E, always with `DATA_PROVIDER=mock` and no network access to real sources. Pushes to `main` then deploy the static web build in mock mode to GitHub Pages. To enable it, set Pages to **Source: GitHub Actions** in the repo settings. The MCP contract, prompt-version and migration gates are added with their milestones.

## Licensing of data

Finansinspektionen and Bolagsverket data are free to reuse, and public filings are stored for analysis. Crawled prices (Avanza, optionally Yahoo) and press-release pages (MFN) come with no reuse licence, so deployments with real data stay private and public demos run on mock data.
