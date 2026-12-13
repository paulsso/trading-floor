// @ts-check
import { join } from 'node:path';
import { TtlCache } from '../cache.js';
import { BorsdataClient } from './borsdata/BorsdataClient.js';
import { BorsdataProvider } from './borsdata/BorsdataProvider.js';

/** @typedef {import('./UpstreamProvider.js').UpstreamProvider} UpstreamProvider */

export class ConfigError extends Error {}

/**
 * Registry of upstream adapters. Adding an upstream = one entry here plus its
 * folder under server/providers/.
 * @type {Record<string, (env: NodeJS.ProcessEnv, opts: { cacheDir: string|null }) => UpstreamProvider>}
 */
const REGISTRY = {
  borsdata: (env, { cacheDir }) => {
    if (!env.API_KEY) {
      throw new ConfigError('API_KEY is not set. Copy .env.example to .env and add your Börsdata API key.');
    }
    return new BorsdataProvider({
      client: new BorsdataClient({ apiKey: env.API_KEY }),
      cache: new TtlCache({ dir: cacheDir ? join(cacheDir, 'borsdata') : null }),
      country: env.MARKET_COUNTRY ?? 'Sweden',
    });
  },
};

/**
 * @param {NodeJS.ProcessEnv} env
 * @param {{ cacheDir?: string|null }} [opts]
 * @returns {UpstreamProvider}
 */
export function createUpstream(env, opts = {}) {
  const name = (env.API_PROVIDER ?? 'borsdata').toLowerCase();
  const factory = REGISTRY[name];
  if (!factory) {
    throw new ConfigError(`Unknown API_PROVIDER "${name}". Available: ${Object.keys(REGISTRY).join(', ')}.`);
  }
  return factory(env, { cacheDir: opts.cacheDir ?? null });
}
