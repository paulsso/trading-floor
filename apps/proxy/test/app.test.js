import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { createAdaptorServer } from '@hono/node-server';
import { ConfigError } from '@tf/core';
import { createApp } from '../src/app.js';
import { loadProxyConfig } from '../src/config.js';

const server = (config = loadProxyConfig({}), logger) =>
  createAdaptorServer({ fetch: createApp({ config, logger }).fetch });

describe('proxy config', () => {
  it('defaults to mock data on port 3000 with the admin UI off', () => {
    expect(loadProxyConfig({})).toEqual({
      DATA_PROVIDER: 'mock',
      DATASTORE_URL: 'sqlite:./data/db.sqlite',
      PORT: 3000,
      ADMIN_UI: false,
      LOG_LEVEL: 'info',
    });
  });

  it('parses booleans and ports', () => {
    const c = loadProxyConfig({ ADMIN_UI: 'true', PORT: '8080', DATA_PROVIDER: 'datastore' });
    expect(c).toMatchObject({ ADMIN_UI: true, PORT: 8080, DATA_PROVIDER: 'datastore' });
  });

  it('fails fast with a readable message', () => {
    expect(() => loadProxyConfig({ DATA_PROVIDER: 'borsdata', PORT: 'x' })).toThrow(ConfigError);
  });
});

describe('proxy routes (supertest)', () => {
  it('GET /healthz reports liveness and the data provider', async () => {
    const res = await request(server()).get('/healthz').expect(200);
    expect(res.body).toMatchObject({ ok: true, dataProvider: 'mock', db: 'not_used' });
    expect(res.body.disclaimer).toMatch(/Not financial advice/);
  });

  it('flags the DB as unchecked in datastore mode until Milestone 3', async () => {
    const res = await request(server(loadProxyConfig({ DATA_PROVIDER: 'datastore' }))).get('/healthz');
    expect(res.body.db).toBe('unchecked');
  });

  it('unknown routes return the JSON error shape with Cache-Control: private under /api', async () => {
    const res = await request(server()).get('/api/nope').expect(404);
    expect(res.body).toEqual({ error: { code: 'not_found', message: 'Route not found.' } });
    expect(res.headers['cache-control']).toBe('private');
  });

  it('errors return 500 JSON and log a redacted line', async () => {
    const logger = { error: vi.fn() };
    const app = createApp({ config: loadProxyConfig({}), logger });
    app.get('/api/boom', () => {
      throw new Error('upstream https://x.se/?api_key=SECRET failed');
    });
    const res = await request(createAdaptorServer({ fetch: app.fetch }))
      .get('/api/boom')
      .expect(500);
    expect(res.body).toEqual({ error: { code: 'internal', message: 'Internal server error.' } });
    expect(logger.error.mock.calls[0][0]).toContain('api_key=***');
    expect(logger.error.mock.calls[0][0]).not.toContain('SECRET');
  });
});
