// @ts-check
/**
 * API proxy: keeps the upstream API key out of the browser.
 *   npm run dev:server   → http://localhost:8787/api/health
 */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { createUpstream, ConfigError } from './providers/index.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
if (existsSync(`${ROOT}.env`)) process.loadEnvFile(`${ROOT}.env`);

const PORT = Number(process.env.PORT ?? 8787);
const CACHE_DIR = process.env.CACHE_DIR ?? `${ROOT}.cache`;

let upstream = null;
let configError = null;
try {
  upstream = createUpstream(process.env, { cacheDir: CACHE_DIR });
} catch (err) {
  if (!(err instanceof ConfigError)) throw err;
  configError = err.message;
  console.warn(`[server] ${configError} Data routes will return 503.`);
}

serve({ fetch: createApp({ upstream, configError }).fetch, port: PORT }, () =>
  console.log(`API proxy (${upstream?.name ?? 'unconfigured'}) on http://localhost:${PORT}`),
);
