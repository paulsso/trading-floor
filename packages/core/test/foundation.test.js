import { describe, it, expect } from 'vitest';
import { z } from 'zod/v4';
import {
  DISCLAIMER,
  NotImplementedError,
  assertConcrete,
  ConfigError,
  parseConfig,
  redact,
} from '../src/index.js';

describe('DISCLAIMER', () => {
  it('uses the exact wording from spec P1', () => {
    expect(DISCLAIMER).toBe('For educational purposes only. Not financial advice.');
  });
});

describe('abstract base pattern', () => {
  class Base {
    constructor() {
      assertConcrete(new.target, Base);
    }
    compute() {
      throw new NotImplementedError('Base.compute');
    }
  }
  class Concrete extends Base {}

  it('direct instantiation throws', () => {
    expect(() => new Base()).toThrow(new TypeError('Base is abstract and cannot be instantiated'));
  });

  it('subclasses instantiate, and a missing override throws NotImplementedError', () => {
    const c = new Concrete();
    expect(() => c.compute()).toThrow(NotImplementedError);
    expect(() => c.compute()).toThrow('Base.compute is not implemented');
  });
});

describe('parseConfig', () => {
  const schema = z.object({
    DATA_PROVIDER: z.enum(['mock', 'datastore']).default('mock'),
    PORT: z.coerce.number().int().positive().default(3000),
  });

  it('applies defaults and coercion', () => {
    expect(parseConfig(schema, {})).toEqual({ DATA_PROVIDER: 'mock', PORT: 3000 });
    expect(parseConfig(schema, { PORT: '8080' }).PORT).toBe(8080);
  });

  it('collects every problem into one readable ConfigError', () => {
    let err;
    try {
      parseConfig(schema, { DATA_PROVIDER: 'nope', PORT: '-1' });
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(ConfigError);
    expect(err.problems).toHaveLength(2);
    expect(err.message).toMatch(/^Invalid configuration:\n {2}- DATA_PROVIDER: .+\n {2}- PORT: .+$/);
  });

  it('labels root-level problems', () => {
    expect(() => parseConfig(z.string(), /** @type {any} */ ({}))).toThrow(/\(root\)/);
  });
});

describe('redact', () => {
  it.each([
    [
      'https://x.io/v1?symbol=VOLV&api_token=abc123&fmt=json',
      'https://x.io/v1?symbol=VOLV&api_token=***&fmt=json',
    ],
    ['https://x.io/v1?apikey=abc123', 'https://x.io/v1?apikey=***'],
    ['https://x.io/v1?authKey=abc123#frag', 'https://x.io/v1?authKey=***#frag'],
    ['GET /a?access_token=t0k3n&b=1', 'GET /a?access_token=***&b=1'],
    ['Authorization: Bearer eyJhbGciOi.J9.x-y_z', 'Authorization: Bearer ***'],
    ['https://user:pa55@host.se/path', 'https://***@host.se/path'],
    ['no secrets here', 'no secrets here'],
  ])('%s', (input, expected) => {
    expect(redact(input)).toBe(expected);
  });

  it('masks explicitly listed secret values and ignores empty or tiny ones', () => {
    expect(redact('key=sk-ant-12345 used', ['sk-ant-12345'])).toBe('key=*** used');
    expect(redact('abc', ['', null, undefined, 'ab'])).toBe('abc');
  });

  it('formats errors without leaking secrets', () => {
    const err = new TypeError('fetch failed: https://api.se/x?token=secret');
    expect(redact(err)).toBe('TypeError: fetch failed: https://api.se/x?token=***');
  });
});
