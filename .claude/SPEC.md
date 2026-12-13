# Stock Valuation Dashboard — Build Spec

> Brief for a coding agent. Read the whole file before writing code, then build in the order given in **§11 Milestones**. Each milestone must leave the app working, linted, tested and green in CI.

---

## 1. Goal

Build a single-page web dashboard that takes a stock ticker and shows whether the stock looks **undervalued, fairly valued or overvalued** on the standard valuation metrics. Each metric is shown with its value, its formula, and how it compares with the stock's sector peers and its own history.

The dashboard is an **educational and analysis tool, not a trading signal generator**. The footer always shows: *"For educational purposes only. Not financial advice."*

### Core user stories

1. As a user, I type a ticker (e.g. `AAPL`) and see a company header with price, market cap, sector and industry.
2. I see every metric from §5, grouped by category, each with a color-coded signal badge.
3. I tap or hover a metric to see its formula, its inputs and how to read it.
4. I compare the stock against its peers in a sortable table.
5. I see a chart of a chosen multiple (e.g. P/E) over time against its own 5-year median.
6. I adjust DCF assumptions (growth, discount rate, terminal growth) with sliders and watch the intrinsic value update live.
7. I see quality checks (ROE, ROIC, debt, margins) that flag possible **value traps**.
8. The app works on a phone screen as well as on a desktop.

---

## 2. Tech stack

| Concern | Choice | Notes |
|---|---|---|
| Language | JavaScript (ES2022+, ES modules) | Add `// @ts-check` and JSDoc types to every module for editor type safety |
| Build tool | Vite | |
| Styling | Tailwind CSS (v4, via `@tailwindcss/vite`) | Dark mode through the `class` strategy |
| Charts | Chart.js (or TradingView `lightweight-charts` for price series) | Wrap chart creation behind one adapter so the library can be swapped |
| Unit tests | Vitest + jsdom | |
| E2E tests | Playwright (milestone 6) | |
| Lint / format | ESLint (flat config) + Prettier | |
| Git hooks | Husky + lint-staged | Lint and format staged files before each commit |
| CI/CD | GitHub Actions | §10 |
| API proxy | A small Node server (Express or Hono) in `/server` | Keeps API keys out of the browser |

No frontend framework. Use plain JS components built from small classes (§4.4). If the codebase grows past what that comfortably supports, propose migrating rather than doing it silently.

---

## 3. Architecture

```
┌──────────────────────────────────────────────────────────────┐
│ UI layer (components, Tailwind)                              │
│   TickerSearch · CompanyHeader · MetricGrid · PeerTable ·    │
│   HistoryChart · DcfPanel · QualityPanel                     │
└───────────────▲──────────────────────────────────────────────┘
                │ view models (plain objects)
┌───────────────┴──────────────────────────────────────────────┐
│ Application layer                                            │
│   DashboardController · Store (pub/sub state)                │
└───────▲───────────────────────▲──────────────────────────────┘
        │                       │
┌───────┴────────┐   ┌──────────┴──────────────────────────────┐
│ Domain layer   │   │ Data layer                              │
│ Metric (abs.)  │   │ DataProvider (abstract)                 │
│ MetricRegistry │   │  ├─ MockProvider (fixtures)             │
│ SignalEngine   │   │  ├─ HttpProvider → /server proxy        │
│ ValuationModel │   │  └─ CachedProvider (decorator)          │
│   (abstract)   │   │ Normalizer → FinancialSnapshot          │
└────────────────┘   └─────────────────────────────────────────┘
```

**Rules**

- The domain layer is **pure**: no DOM access, no network calls, no `Date.now()` without injection. It must be 100% unit-testable.
- The UI never calls a provider directly. All data goes through the controller.
- All external data is normalized into a single `FinancialSnapshot` shape (§4.2) before the domain layer sees it.

### Directory layout

```
/
├─ index.html
├─ src/
│  ├─ main.js
│  ├─ styles.css                 # @import "tailwindcss"; plus theme tokens
│  ├─ app/
│  │  ├─ DashboardController.js
│  │  └─ Store.js
│  ├─ domain/
│  │  ├─ metrics/
│  │  │  ├─ Metric.js            # abstract base
│  │  │  ├─ RatioMetric.js       # abstract: numerator / denominator
│  │  │  ├─ YieldMetric.js       # abstract: inverse ratio, higher = cheaper
│  │  │  ├─ earnings/            # PE.js, ForwardPE.js, PEG.js, EarningsYield.js
│  │  │  ├─ enterprise/          # EvEbitda.js, EvEbit.js, EvSales.js
│  │  │  ├─ assets/              # PS.js, PB.js, PFcf.js, FcfYield.js, DividendYield.js
│  │  │  ├─ quality/             # ROE.js, ROIC.js, DebtToEquity.js, NetMargin.js
│  │  │  └─ MetricRegistry.js
│  │  ├─ valuation/
│  │  │  ├─ ValuationModel.js    # abstract base
│  │  │  ├─ DcfModel.js
│  │  │  ├─ DividendDiscountModel.js
│  │  │  └─ GrahamNumber.js
│  │  ├─ signals/
│  │  │  ├─ SignalEngine.js
│  │  │  └─ thresholds.js        # default and per-sector bands
│  │  └─ math/
│  │     ├─ stats.js             # median, percentile, zScore
│  │     └─ safe.js              # safeDivide, isFiniteNumber
│  ├─ data/
│  │  ├─ DataProvider.js         # abstract base
│  │  ├─ MockProvider.js
│  │  ├─ HttpProvider.js
│  │  ├─ CachedProvider.js
│  │  ├─ normalize.js
│  │  └─ fixtures/               # AAPL.json, JPM.json, a loss-making co., a cyclical
│  ├─ ui/
│  │  ├─ Component.js            # abstract base
│  │  ├─ components/
│  │  └─ charts/ChartAdapter.js
│  └─ utils/format.js            # currency, %, multiples (e.g. "23.4×")
├─ server/
│  ├─ index.js                   # proxy: /api/:resource/:ticker
│  └─ providers/                 # one adapter per upstream API
├─ tests/
│  ├─ unit/                      # mirrors src/
│  └─ e2e/
├─ .github/workflows/ci.yml
├─ .env.example                  # API_PROVIDER, API_KEY (never commit .env)
└─ README.md
```

---

## 4. Core abstractions

Use abstract base classes wherever behaviour is shared. In JS, enforce abstractness with `if (new.target === Base) throw new TypeError('abstract')` in the constructor, and make abstract methods throw `NotImplementedError`.

### 4.1 `DataProvider` (abstract)

```js
/** @abstract */
export class DataProvider {
  /** @returns {Promise<Quote>} */            async getQuote(ticker) {}
  /** @returns {Promise<CompanyProfile>} */   async getProfile(ticker) {}
  /** @returns {Promise<Statement[]>} */      async getIncomeStatements(ticker, { period, limit }) {}
  /** @returns {Promise<Statement[]>} */      async getBalanceSheets(ticker, { period, limit }) {}
  /** @returns {Promise<Statement[]>} */      async getCashFlows(ticker, { period, limit }) {}
  /** @returns {Promise<Estimates>} */        async getEstimates(ticker) {}        // forward EPS, growth
  /** @returns {Promise<string[]>} */         async getPeers(ticker) {}
  /** @returns {Promise<PricePoint[]>} */     async getPriceHistory(ticker, { years }) {}
}
```

- `MockProvider` reads `/src/data/fixtures/*.json`. It is the **default in dev and tests**, so the app runs with no API key.
- `HttpProvider` calls the local `/server` proxy. The proxy holds the key and maps the upstream API to the shapes above. Pick one upstream provider (e.g. Financial Modeling Prep, Finnhub, Alpha Vantage, Polygon) in `server/providers/`. Adding another must not touch any frontend code.
- `CachedProvider` wraps any provider (decorator pattern). It caches in memory and in `localStorage`, with a TTL per resource (quotes 60 s, statements 24 h). Wrap every `localStorage` call in `try/catch`.

### 4.2 `FinancialSnapshot` (normalized input to the domain layer)

```js
/**
 * @typedef {Object} FinancialSnapshot
 * @property {string} ticker
 * @property {string} sector
 * @property {number} price
 * @property {number} sharesOutstanding
 * @property {number} marketCap
 * @property {TTM} ttm            // trailing-twelve-month figures
 * @property {Balance} balance    // most recent balance sheet
 * @property {Estimates} estimates
 * @property {Annual[]} history   // up to 10 annual periods, for historical multiples
 */
// TTM: revenue, ebitda, ebit, netIncome, eps, operatingCashFlow, capex,
//      dividendsPerShare, taxRate, interestExpense
// Balance: totalDebt, cashAndEquivalents, totalEquity, bookValuePerShare
// Estimates: forwardEps, epsGrowthRate (decimal, e.g. 0.12)
```

Derived values must live in **one** helper module, never be recomputed ad hoc:

- `enterpriseValue = marketCap + totalDebt − cashAndEquivalents`
- `freeCashFlow = operatingCashFlow − |capex|`
- `nopat = ebit × (1 − taxRate)`
- `investedCapital = totalDebt + totalEquity − cashAndEquivalents`

### 4.3 `Metric` (abstract)

```js
/** @abstract */
export class Metric {
  /** @type {string} */ id;          // 'pe', 'ev_ebitda', …
  /** @type {string} */ label;       // 'P/E (TTM)'
  /** @type {'earnings'|'enterprise'|'assets'|'quality'} */ category;
  /** @type {string} */ formula;     // human-readable, shown in the tooltip
  /** @type {string} */ description; // one-sentence plain-language explanation
  /** @type {'lowerIsCheaper'|'higherIsCheaper'|'higherIsBetter'} */ direction;
  /** @type {'multiple'|'percent'|'ratio'} */ format;

  /** @abstract @returns {MetricResult} */
  compute(snapshot) {}

  /** @returns {string[]} reasons the metric is not meaningful, e.g. ['negative earnings'] */
  validate(snapshot) { return []; }
}

/** @typedef {{ value: number|null, inputs: Record<string, number>, warnings: string[] }} MetricResult */
```

- `RatioMetric extends Metric` implements `compute()` from `numerator(snapshot)` and `denominator(snapshot)`. It returns `value: null` with a warning when the denominator is ≤ 0 or not finite.
- `YieldMetric extends RatioMetric` sets `direction = 'higherIsCheaper'`.
- Each concrete metric is usually under 15 lines.
- `MetricRegistry` holds every metric. The UI iterates the registry, so **adding a metric means adding one class and registering it**, with no UI changes.

### 4.4 `ValuationModel` (abstract)

```js
/** @abstract */
export class ValuationModel {
  id; label; description;
  /** @abstract @returns {ParamSpec[]} */ params() {}          // drives the UI sliders
  /** @abstract @returns {ValuationResult} */ value(snapshot, params) {}
}
/** @typedef {{ intrinsicValuePerShare: number|null, marginOfSafety: number|null, warnings: string[], breakdown?: object }} ValuationResult */
// marginOfSafety = (intrinsic − price) / intrinsic
```

### 4.5 `Component` (abstract, UI)

```js
/** @abstract */
export class Component {
  constructor(root, store) {}
  /** @abstract @returns {string} */ template(state) {}  // returns an HTML string with Tailwind classes
  mount() {}    // subscribes to the store, first render
  update() {}   // re-renders on state change
  unmount() {}  // unsubscribes, removes listeners
}
```

Escape every string from the API before it goes into a template (write a tiny `escapeHtml` helper and test it).

---

## 5. Metric catalogue

Implement all of these. "N/A when" cases must return `null` with a warning, never `Infinity`, `NaN` or a misleading negative multiple.

### Earnings-based

| id | Label | Formula | Direction | N/A when |
|---|---|---|---|---|
| `pe` | P/E (TTM) | price ÷ TTM EPS | lower = cheaper | EPS ≤ 0 |
| `forward_pe` | Forward P/E | price ÷ forward EPS | lower = cheaper | forward EPS ≤ 0 or missing |
| `peg` | PEG | P/E ÷ (EPS growth × 100) | lower = cheaper | P/E is N/A or growth ≤ 0 |
| `earnings_yield` | Earnings yield | TTM EPS ÷ price | higher = cheaper | — (negative values allowed, flagged) |

### Enterprise value

| id | Label | Formula | Direction | N/A when |
|---|---|---|---|---|
| `ev_ebitda` | EV/EBITDA | EV ÷ EBITDA | lower = cheaper | EBITDA ≤ 0 |
| `ev_ebit` | EV/EBIT | EV ÷ EBIT | lower = cheaper | EBIT ≤ 0 |
| `ev_sales` | EV/Sales | EV ÷ revenue | lower = cheaper | revenue ≤ 0 |

### Sales, assets, cash flow

| id | Label | Formula | Direction | N/A when |
|---|---|---|---|---|
| `ps` | P/S | market cap ÷ revenue | lower = cheaper | revenue ≤ 0 |
| `pb` | P/B | price ÷ book value per share | lower = cheaper | BVPS ≤ 0 |
| `p_fcf` | P/FCF | market cap ÷ FCF | lower = cheaper | FCF ≤ 0 |
| `fcf_yield` | FCF yield | FCF ÷ market cap | higher = cheaper | — |
| `dividend_yield` | Dividend yield | annual DPS ÷ price | higher = cheaper | no dividend → show "—", not N/A |

### Quality checks (not valuation on their own; they flag value traps)

| id | Label | Formula | Direction | N/A when |
|---|---|---|---|---|
| `roe` | ROE | net income ÷ total equity | higher = better | equity ≤ 0 |
| `roic` | ROIC | NOPAT ÷ invested capital | higher = better | invested capital ≤ 0 |
| `debt_equity` | Debt/Equity | total debt ÷ total equity | lower = better | equity ≤ 0 |
| `net_margin` | Net margin | net income ÷ revenue | higher = better | revenue ≤ 0 |

### Intrinsic value models

| id | Model | Formula | Default params | N/A when |
|---|---|---|---|---|
| `dcf` | Discounted cash flow (2-stage) | Σ FCFₜ/(1+r)ᵗ for t = 1..N, plus TV/(1+r)ᴺ, where TV = FCF_N·(1+g)/(r−g); then (PV + cash − debt) ÷ shares | N = 5 y, stage-1 growth = analyst EPS growth (clamped to −20%…+30%), r = 9%, g = 2.5% | FCF ≤ 0 or r ≤ g |
| `ddm` | Gordon growth (dividend discount) | D₁ ÷ (r − g), where D₁ = DPS·(1+g) | r = 8%, g = 3% | no dividend or r ≤ g |
| `graham` | Graham number | √(22.5 × EPS × BVPS) | — | EPS ≤ 0 or BVPS ≤ 0 |

DCF and DDM params are adjustable in the UI (§7). Show a **sensitivity grid** (r ± 1%, g ± 0.5%) under the DCF result, because small input changes swing the output a lot.

---

## 6. Signal engine

For each valuation metric, produce a signal: `cheap | fair | expensive | n/a`, plus a short explanation.

**Compare in this order of priority:**

1. **Against peers:** the metric's percentile within the peer group (the peers from `getPeers` plus the stock itself). Bottom 30% = cheap, top 30% = expensive (flip this for `higherIsCheaper` metrics).
2. **Against its own history:** the current value against the stock's own 5-year median. More than 20% below the median = cheap, more than 20% above = expensive.
3. **Fallback absolute bands** from `thresholds.js` when there are fewer than 3 peers and less than 3 years of history. Keep the bands in config, per sector, with a `default` entry. Examples for `default`: P/E < 15 cheap, > 25 expensive; PEG < 1 cheap, > 2 expensive; EV/EBITDA < 10 cheap, > 15 expensive; P/B < 1 cheap, > 3 expensive; FCF yield > 5% cheap, < 2% expensive.

The UI must say which basis was used, e.g. *"Cheap vs peers (18th percentile)"* or *"Expensive vs 5y median (+34%)"*.

**Value-trap flags** (shown as warnings in the quality panel and on the summary card):

- A low P/E **and** ROE < 8%
- A low P/E **and** Debt/Equity > 2 (skip this check for the Financials sector)
- A low P/E **and** EPS falling year over year
- Cyclical sectors (Energy, Materials, Industrials, Autos): when the P/E is in the bottom 20% of its own history, warn *"P/E may be depressed by peak-cycle earnings"*

**Summary card:** show the count of cheap / fair / expensive signals. Do **not** compute a single "buy score". Label the card *"Signal summary"*, not *"Rating"*.

---

## 7. UI specification

### Layout (mobile first)

```
┌──────────────────────────────────────────┐
│ [Ticker search…]                 [☾/☀]   │
├──────────────────────────────────────────┤
│ Company header: name · ticker · sector   │
│ price · day change · market cap          │
├──────────────────────────────────────────┤
│ Signal summary: 6 cheap · 4 fair · 2 exp │
│ ⚠ value-trap warnings (if any)           │
├──────────────────────────────────────────┤
│ Tabs: Metrics | Peers | History | DCF    │
├──────────────────────────────────────────┤
│ Metrics tab: cards grouped by category   │
│  ┌ P/E (TTM) ───────── 23.4× [EXPENSIVE]┐ │
│  │ vs peers: 72nd pct · vs 5y med: +12% │ │
│  └──────────────────────────── (i) ─────┘ │
└──────────────────────────────────────────┘
```

- **≥ 1024 px:** two-column layout. Metrics on the left; the peers / history / DCF panels on the right.
- **Metric card:** label, value, signal badge, a comparison line, and an `(i)` button that opens a popover with the formula, the actual input numbers used, the description and any warnings.
- **Badge colors** (Tailwind): cheap = `emerald`, fair = `slate`, expensive = `rose`, n/a = `zinc` with a dashed border. Every badge must also carry a text label; never rely on color alone.
- **Peers tab:** a sortable table. Rows are tickers and columns are the main multiples. Highlight the selected stock's row, and show the peer median as a footer row.
- **History tab:** a dropdown to choose the multiple, a line chart of its annual value, and horizontal lines for the 5-year median and ±1σ.
- **DCF tab:** sliders for each `ParamSpec`. Show the intrinsic value per share, the current price, the margin of safety (green when positive, red when negative), the sensitivity grid, and the DDM and Graham results below for comparison.
- **States:** loading skeletons, an empty state ("Search a ticker to begin"), error states (unknown ticker, rate limit, network). Partial data must still render: show the metrics that can be computed and mark the rest N/A.
- **Accessibility:** keyboard navigable, focus rings visible, ARIA labels on icon buttons, contrast passes WCAG AA in both themes.
- **Formatting:** multiples as `23.4×`, percentages to 1 decimal place, large currency as `$2.91T` / `$450.2B`.

---

## 8. State and controller

- `Store`: a minimal pub/sub with `getState()`, `setState(partial)` and `subscribe(fn) → unsubscribe`.
- State shape: `{ ticker, status: 'idle'|'loading'|'ready'|'error', snapshot, peers: FinancialSnapshot[], metrics: Record<id, MetricResult & Signal>, valuation: Record<modelId, ValuationResult>, dcfParams, error }`.
- `DashboardController.load(ticker)` fetches the snapshot and peers in parallel (`Promise.allSettled`), runs the registry and signal engine, and writes the state once. A peer that fails to load is dropped with a console warning; it must not fail the whole load.
- Debounce DCF slider changes (~100 ms). Recompute only the valuation, without refetching.

---

## 9. Testing requirements

Every feature ships with unit tests. The coverage gate in CI is **≥ 90% for `src/domain`** and **≥ 80% overall**.

Use fixture-driven tests. Include at least these fixtures: a profitable large-cap, a bank (Financials), a loss-making growth company, and a cyclical company at peak earnings.

### Pseudo-code test plan

```text
describe Metric (abstract)
  it throws when instantiated directly
  it throws NotImplementedError when compute() is not overridden

describe RatioMetric
  given numerator 100, denominator 4 → value 25, no warnings
  given denominator 0 → value null, warning "denominator is zero"
  given denominator negative → value null, warning names the input (e.g. "negative earnings")
  given NaN input → value null, warning "missing data"

describe PE
  fixture AAPL → value ≈ price / ttm.eps (to 2 decimals)
  loss-making fixture → value null, warning "negative earnings"

describe PEG
  P/E 20, growth 0.10 → 2.0
  growth 0 or negative → null
  P/E null → null

describe derived values
  enterpriseValue = marketCap + totalDebt − cash
  freeCashFlow treats capex as positive or negative consistently
  nopat uses the effective tax rate, clamped to [0, 0.5]

describe MetricRegistry
  registering a duplicate id throws
  byCategory('earnings') returns exactly the earnings metrics
  computeAll(snapshot) returns one result per registered metric and never throws

describe DcfModel
  hand-computed 3-year case matches to within $0.01
  r <= g → intrinsic null, warning "discount rate must exceed terminal growth"
  FCF <= 0 → null
  raising r lowers intrinsic value (monotonicity property test over a range)
  sensitivity grid is 3×3 and its centre cell equals the base result

describe DividendDiscountModel
  DPS 2, g 0.03, r 0.08 → 2·1.03 / 0.05 = 41.20
  no dividend → null

describe GrahamNumber
  EPS 5, BVPS 20 → sqrt(22.5·5·20) ≈ 47.43
  negative EPS → null

describe SignalEngine
  ≥3 peers: value at the 10th percentile, lowerIsCheaper → cheap, basis 'peers'
  same percentile, higherIsCheaper → expensive
  <3 peers but 5y history: 25% below the median → cheap, basis 'history'
  neither available → absolute bands for the sector, else 'default' bands
  null metric value → 'n/a'

describe value-trap flags
  low P/E + ROE 5% → flag 'low-roe'
  bank fixture with D/E 8 → NO leverage flag (Financials exempt)
  cyclical fixture at peak → flag 'peak-cycle'

describe stats
  median of even and odd lengths; percentile of ties; empty array → null

describe CachedProvider
  second call within the TTL does not hit the inner provider (spy)
  call after the TTL expires hits the inner provider
  a localStorage failure falls back to memory without throwing

describe normalize
  maps the upstream payload → FinancialSnapshot; missing fields → null, not 0

describe escapeHtml
  escapes < > & " '

describe Component (jsdom)
  MetricCard renders label, formatted value and badge text
  n/a card renders a dashed border and a tooltip with the warning
  unmount() removes the store subscription (store has 0 listeners afterwards)

describe DashboardController (MockProvider)
  load('AAPL') → status goes loading → ready; the metrics map has every registry id
  one failing peer → still ready; the peer is excluded
  unknown ticker → status error with a readable message

e2e (Playwright, MockProvider)
  search AAPL → header shows the ticker; ≥ 12 metric cards visible
  open the (i) popover → the formula text is visible
  move the DCF discount-rate slider up → intrinsic value decreases
  mobile viewport 390×844 → no horizontal scroll
```

---

## 10. CI/CD

`.github/workflows/ci.yml`, triggered on pull requests and pushes to `main`:

1. **Setup:** checkout, Node LTS, `npm ci` with npm caching
2. **Lint:** `npm run lint` (ESLint) and `npm run format:check` (Prettier)
3. **Type check:** `npm run typecheck` (`tsc --noEmit --allowJs --checkJs` over the JSDoc types)
4. **Unit tests:** `npm run test:coverage`. Fail if coverage is under the thresholds in §9. Upload the coverage report as an artifact.
5. **Build:** `npm run build`
6. **E2E:** `npm run test:e2e` against `vite preview`, with `MockProvider` forced through `VITE_DATA_PROVIDER=mock`
7. **Deploy** (on `main` only, after all the above pass): deploy the static build to GitHub Pages (or Netlify/Vercel) in mock mode. The proxy deploys separately; see the README.

Required `package.json` scripts: `dev`, `dev:server`, `build`, `preview`, `lint`, `format`, `format:check`, `typecheck`, `test`, `test:coverage`, `test:e2e`.

Branch protection: CI must pass before merge. Use conventional commits (`feat:`, `fix:`, `test:` …).

---

## 11. Milestones (build in this order)

| # | Milestone | Done when |
|---|---|---|
| 0 | **Scaffold:** Vite, Tailwind, ESLint, Prettier, Vitest, Husky, the CI workflow, the directory layout, a README | CI is green on an empty app |
| 1 | **Domain core:** `safe.js`, `stats.js`, derived values, `Metric` / `RatioMetric` / `YieldMetric`, every metric in §5, `MetricRegistry` | All §9 metric tests pass; domain coverage ≥ 90% |
| 2 | **Data layer:** `DataProvider`, `MockProvider` with the 4 fixtures plus peer fixtures, `normalize`, `CachedProvider` | Controller tests pass using the mock data |
| 3 | **UI shell:** `Store`, `DashboardController`, `Component`, search, header, metric grid with badges and popovers, dark mode, loading/empty/error states | The app runs end to end on mock data |
| 4 | **Signals:** `SignalEngine`, thresholds, value-trap flags, signal summary, peers tab | Signal tests pass; the badges show their basis |
| 5 | **Valuation:** DCF / DDM / Graham, DCF panel with sliders and sensitivity grid, history tab with chart | Valuation tests pass; sliders update live |
| 6 | **Live data:** `/server` proxy with one upstream adapter, `HttpProvider`, `.env.example`, rate-limit handling, E2E tests | Real tickers load locally with a key; CI still runs on mock data |
| 7 | **Polish:** accessibility pass, responsive QA, performance (a ticker load renders in < 1.5 s on cached data), README with screenshots | All acceptance criteria in §12 met |

After each milestone, stop and summarize what was built, what was tested and any deviations from this spec.

---

## 12. Acceptance criteria

- [ ] `npm run dev` works with **no API key**, using mock data
- [ ] Every metric in §5 is shown, with its formula and input values in the popover
- [ ] No metric ever shows `NaN`, `Infinity` or a negative multiple. These cases show N/A with a reason
- [ ] Every signal states its basis (peers, history or absolute bands)
- [ ] Value-trap warnings appear for the relevant fixtures
- [ ] DCF sliders update the result within ~100 ms, and the sensitivity grid is correct
- [ ] Adding a new metric takes one new class file plus one registry line, with no UI edits
- [ ] Swapping the upstream data API requires changes only in `server/providers/`
- [ ] CI covers lint, typecheck, unit tests with coverage gates, build, E2E and deploy
- [ ] Usable on a 390 px wide screen and passes WCAG AA contrast in both themes
- [ ] The "Not financial advice" disclaimer is visible in the footer

## 13. Out of scope (v1)

User accounts, portfolios, order placement or broker integration, real-time streaming quotes, technical indicators (RSI, MACD, moving averages; planned for v2), alerts and notifications.

## 14. Conventions

- One class per file; file name = class name. Pure functions in lowercase modules.
- No magic numbers in the domain layer. Thresholds and defaults go in config.
- Money is stored as plain numbers in the reporting currency. Show the currency code in the header when it isn't USD.
- Never swallow errors silently: log them with context and surface a readable message in the UI.
- Never commit secrets. `.env` is in `.gitignore`; only `.env.example` is committed.
