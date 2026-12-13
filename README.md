# Trading Floor — Stock Valuation Dashboard

A single-page dashboard that takes a stock ticker and shows whether it looks undervalued, fairly valued or
overvalued on standard valuation metrics, compared against its sector peers and its own history.

> **For educational purposes only. Not financial advice.**

The full build spec lives in [`.claude/SPEC.md`](.claude/SPEC.md).

## Status

| Milestone                                                   | State   |
| ----------------------------------------------------------- | ------- |
| 0 · Scaffold (Vite, Tailwind, ESLint, Prettier, Vitest, CI) | Done    |
| 1 · Domain core (metrics, registry)                         | Pending |
| 2 · Data layer (providers, fixtures, normalize)             | Pending |
| 3 · UI shell                                                | Pending |
| 4 · Signals                                                 | Pending |
| 5 · Valuation (DCF / DDM / Graham)                          | Pending |
| 6 · Live data (server proxy)                                | Pending |
| 7 · Polish                                                  | Pending |

## Getting started

Requires Node 20+.

```sh
npm install
npm run dev          # http://localhost:5173 — runs on mock data, no API key needed
```

## Scripts

| Script                  | What it does                                               |
| ----------------------- | ---------------------------------------------------------- |
| `npm run dev`           | Vite dev server                                            |
| `npm run dev:server`    | API proxy on port 8787 (placeholder until milestone 6)     |
| `npm run build`         | Production build to `dist/`                                |
| `npm run preview`       | Serve the production build                                 |
| `npm run lint`          | ESLint                                                     |
| `npm run format`        | Prettier (write)                                           |
| `npm run format:check`  | Prettier (check only)                                      |
| `npm run typecheck`     | `tsc` over the JSDoc types (`jsconfig.json`)               |
| `npm test`              | Vitest unit tests                                          |
| `npm run test:coverage` | Unit tests with coverage gates (≥ 90% domain, ≥ 80% total) |
| `npm run test:e2e`      | Playwright against `vite preview` in mock mode             |

## Configuration

Copy `.env.example` to `.env`. `VITE_DATA_PROVIDER` selects `mock` (default) or `http`. The proxy reads
`API_PROVIDER` and `API_KEY`; keys never reach the browser. Never commit `.env`.

## CI/CD

`.github/workflows/ci.yml` runs lint, format check, type check, unit tests with coverage, build and E2E on
every pull request and push to `main`. Pushes to `main` then deploy the static build (mock mode) to GitHub
Pages — enable Pages with **Source: GitHub Actions** in the repo settings. The proxy is deployed separately
(documented in milestone 6).
