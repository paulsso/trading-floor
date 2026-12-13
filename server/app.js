// @ts-check
import { Hono } from 'hono';
import { DataError, ProviderError, RateLimitError, UnknownTickerError } from '../src/data/errors.js';

/** @typedef {import('./providers/UpstreamProvider.js').UpstreamProvider} UpstreamProvider */

const PERIODS = new Set(['annual', 'ttm', 'quarter']);
const MAX_LIMIT = 40;
const MAX_YEARS = 20;
const MAX_BATCH = 50;

class BadRequest extends Error {}

/**
 * @param {string|undefined} raw @param {number} max @param {string} name
 * @returns {number|undefined}
 */
function intParam(raw, max, name) {
  if (raw === undefined || raw === '') return undefined;
  const v = Number(raw);
  if (!Number.isInteger(v) || v < 1 || v > max) throw new BadRequest(`${name} must be an integer 1–${max}`);
  return v;
}

/** @param {string|undefined} raw */
function periodParam(raw) {
  if (raw === undefined) return undefined;
  if (!PERIODS.has(raw)) throw new BadRequest('period must be annual, ttm or quarter');
  return /** @type {import('../src/data/types.js').Period} */ (raw);
}

/**
 * Builds the proxy app. `upstream` is null when configuration is missing; data
 * routes then answer 503 with `configError` so the UI can explain what to do.
 *
 * @param {{ upstream: UpstreamProvider|null, configError?: string|null }} options
 */
export function createApp({ upstream, configError = null }) {
  const app = new Hono();

  app.get('/api/health', (c) =>
    c.json({
      ok: Boolean(upstream),
      provider: upstream?.name ?? null,
      configured: Boolean(upstream),
      error: configError,
      ...(upstream ? { usage: upstream.status() } : {}),
    }),
  );

  app.use('/api/*', async (c, next) => {
    if (!upstream) return c.json({ error: configError ?? 'Data provider not configured.' }, 503);
    await next();
  });

  const up = () => /** @type {UpstreamProvider} */ (upstream);

  app.get('/api/search', async (c) => c.json({ results: await up().search(c.req.query('q') ?? '') }));

  app.get('/api/quotes', async (c) => {
    const tickers = (c.req.query('tickers') ?? '')
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    if (tickers.length > MAX_BATCH) throw new BadRequest(`At most ${MAX_BATCH} tickers per request`);
    return c.json({ quotes: await up().getQuotes(tickers) });
  });

  /** @type {Record<string, (ticker: string, q: (k: string) => string|undefined) => Promise<unknown>>} */
  const resources = {
    quote: (t) => up().getQuote(t),
    profile: (t) => up().getProfile(t),
    income: (t, q) =>
      up().getIncomeStatements(t, {
        period: periodParam(q('period')),
        limit: intParam(q('limit'), MAX_LIMIT, 'limit'),
      }),
    balance: (t, q) =>
      up().getBalanceSheets(t, {
        period: periodParam(q('period')),
        limit: intParam(q('limit'), MAX_LIMIT, 'limit'),
      }),
    cashflow: (t, q) =>
      up().getCashFlows(t, {
        period: periodParam(q('period')),
        limit: intParam(q('limit'), MAX_LIMIT, 'limit'),
      }),
    estimates: (t) => up().getEstimates(t),
    peers: (t) => up().getPeers(t),
    prices: (t, q) => up().getPriceHistory(t, { years: intParam(q('years'), MAX_YEARS, 'years') }),
  };

  app.get('/api/:resource/:ticker', async (c) => {
    const handler = resources[c.req.param('resource')];
    if (!handler) return c.json({ error: 'Unknown resource' }, 404);
    return c.json(await handler(c.req.param('ticker'), (k) => c.req.query(k)));
  });

  app.onError((err, c) => {
    if (err instanceof BadRequest) return c.json({ error: err.message }, 400);
    if (err instanceof UnknownTickerError) return c.json({ error: err.message, code: 'unknown_ticker' }, 404);
    if (err instanceof RateLimitError) {
      if (err.retryAfterSeconds) c.header('Retry-After', String(err.retryAfterSeconds));
      return c.json({ error: err.message, retryAfter: err.retryAfterSeconds }, 429);
    }
    console.error(`[api] ${c.req.method} ${c.req.path} failed:`, err);
    if (err instanceof ProviderError) {
      const status = err.status === 404 ? 404 : 502;
      return c.json({ error: err.message }, status);
    }
    if (err instanceof DataError) return c.json({ error: err.message }, 502);
    return c.json({ error: 'Internal server error' }, 500);
  });

  return app;
}
