// @ts-check
import { Hono } from 'hono';
import { DISCLAIMER, redact } from '@tf/core';

/** @typedef {import('./config.js').ProxyConfig} ProxyConfig */

/**
 * Builds the REST API app (spec §10). Milestone 0 serves only /healthz; the
 * /api/* routes arrive with AnalysisService (M1) and the datastore (M6).
 *
 * @param {{ config: ProxyConfig, logger?: Pick<Console, 'error'> }} options
 */
export function createApp({ config, logger = console }) {
  const app = new Hono();

  app.use('/api/*', async (c, next) => {
    await next();
    c.header('Cache-Control', 'private');
  });

  app.get('/healthz', (c) =>
    c.json({
      ok: true,
      dataProvider: config.DATA_PROVIDER,
      // The DB check is added with the datastore in Milestone 3.
      db: config.DATA_PROVIDER === 'datastore' ? 'unchecked' : 'not_used',
      disclaimer: DISCLAIMER,
    }),
  );

  app.notFound((c) => c.json({ error: { code: 'not_found', message: 'Route not found.' } }, 404));

  app.onError((err, c) => {
    logger.error(`[proxy] ${c.req.method} ${redact(c.req.path)} failed: ${redact(err)}`);
    return c.json({ error: { code: 'internal', message: 'Internal server error.' } }, 500);
  });

  return app;
}
