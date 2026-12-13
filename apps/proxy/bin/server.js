#!/usr/bin/env node
// @ts-check
import { serve } from '@hono/node-server';
import { ConfigError } from '@tf/core';
import { createApp } from '../src/app.js';
import { loadProxyConfig } from '../src/config.js';

let config;
try {
  config = loadProxyConfig(process.env);
} catch (err) {
  if (err instanceof ConfigError) {
    console.error(err.message);
    process.exit(1);
  }
  throw err;
}

serve({ fetch: createApp({ config }).fetch, port: config.PORT }, () =>
  console.log(`proxy (${config.DATA_PROVIDER}) on http://localhost:${config.PORT}`),
);
