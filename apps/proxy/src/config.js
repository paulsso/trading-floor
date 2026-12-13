// @ts-check
import { z } from 'zod/v4';
import { parseConfig } from '@tf/core';

const bool = z
  .enum(['true', 'false', '1', '0'])
  .default('false')
  .transform((v) => v === 'true' || v === '1');

/** Proxy configuration (spec §14). Grows as routes are added. */
export const proxyConfigSchema = z.object({
  DATA_PROVIDER: z.enum(['mock', 'datastore']).default('mock'),
  DATASTORE_URL: z.string().default('sqlite:./data/db.sqlite'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  ADMIN_UI: bool,
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
});

/** @typedef {z.infer<typeof proxyConfigSchema>} ProxyConfig */

/**
 * @param {Record<string, string | undefined>} env
 * @returns {ProxyConfig}
 */
export function loadProxyConfig(env) {
  return parseConfig(proxyConfigSchema, env);
}
