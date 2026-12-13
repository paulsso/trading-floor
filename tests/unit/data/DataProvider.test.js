import { describe, it, expect } from 'vitest';
import { DataProvider } from '../../../src/data/DataProvider.js';
import { NotImplementedError } from '../../../src/data/errors.js';

class Bare extends DataProvider {}

class QuoteOnly extends DataProvider {
  /** @param {string} t */
  async getQuote(t) {
    if (t === 'BAD') throw new Error('nope');
    return /** @type {any} */ ({ ticker: t, price: 1 });
  }
}

describe('DataProvider (abstract)', () => {
  it('throws when instantiated directly', () => {
    expect(() => new DataProvider()).toThrow(TypeError);
  });

  it.each([
    'getQuote',
    'getProfile',
    'getIncomeStatements',
    'getBalanceSheets',
    'getCashFlows',
    'getEstimates',
    'getPeers',
    'getPriceHistory',
  ])('%s throws NotImplementedError unless overridden', async (method) => {
    await expect(/** @type {any} */ (new Bare())[method]('X')).rejects.toBeInstanceOf(NotImplementedError);
  });

  it('default getQuotes fans out to getQuote and drops failures', async () => {
    const quotes = await new QuoteOnly().getQuotes(['A', 'BAD', 'B']);
    expect(quotes.map((q) => q.ticker)).toEqual(['A', 'B']);
  });
});
