import { describe, it, expect } from 'vitest';
import { MockProvider } from '../../../src/data/MockProvider.js';
import { UnknownTickerError } from '../../../src/data/errors.js';

const provider = new MockProvider();

describe('MockProvider', () => {
  it('bundles the four required fixture archetypes plus peers', () => {
    expect(provider.tickers()).toEqual(expect.arrayContaining(['NVRK B', 'FJBK A', 'MOLN', 'STAL B']));
    expect(provider.tickers().length).toBeGreaterThanOrEqual(12);
  });

  it('accepts any ticker spelling', async () => {
    expect((await provider.getQuote('nvrk-b')).ticker).toBe('NVRK B');
  });

  it('throws UnknownTickerError for an unknown ticker', async () => {
    await expect(provider.getQuote('NOPE')).rejects.toBeInstanceOf(UnknownTickerError);
  });

  it('returns statements newest first, limited, with only the relevant fields', async () => {
    const income = await provider.getIncomeStatements('NVRK B', { period: 'annual', limit: 3 });
    expect(income.map((s) => s.fiscalYear)).toEqual([2025, 2024, 2023]);
    expect(income[0]).toHaveProperty('eps');
    expect(income[0]).not.toHaveProperty('totalEquity');

    const balance = await provider.getBalanceSheets('NVRK B', { period: 'quarter', limit: 1 });
    expect(balance[0]).toHaveProperty('totalEquity');
    expect(balance[0]).not.toHaveProperty('eps');

    const cash = await provider.getCashFlows('NVRK B', { period: 'ttm' });
    expect(cash[0].period).toBe('ttm');
    expect(cash[0]).toHaveProperty('freeCashFlow');
  });

  it('defaults to annual statements and an unlimited-but-capped list', async () => {
    const income = await provider.getIncomeStatements('NVRK B');
    expect(income.every((s) => s.period === 'annual')).toBe(true);
    expect(income).toHaveLength(10);
  });

  it('serves profile, estimates and peers', async () => {
    expect((await provider.getProfile('FJBK A')).sector).toBe('Financials');
    expect((await provider.getEstimates('MOLN')).source).toBe('none');
    expect(await provider.getPeers('STAL B')).toEqual(['MALM', 'JERN B']);
  });

  it('filters price history by years', async () => {
    const all = await provider.getPriceHistory('NVRK B');
    const two = await provider.getPriceHistory('NVRK B', { years: 2 });
    expect(two.length).toBeLessThan(all.length);
    expect(two.length).toBeGreaterThanOrEqual(24);
  });

  it('returns copies so callers cannot mutate fixtures', async () => {
    const q = await provider.getQuote('NVRK B');
    q.price = -1;
    expect((await provider.getQuote('NVRK B')).price).toBeGreaterThan(0);
  });

  it('supports injected fixtures and simulated latency', async () => {
    const fixtures = { X: { quote: { ticker: 'X', price: 1 } } };
    const p = new MockProvider({ fixtures: /** @type {any} */ (fixtures), latencyMs: 1 });
    expect((await p.getQuote('x')).price).toBe(1);
  });

  it('handles empty price history', async () => {
    const fixtures = { X: { quote: { ticker: 'X' }, priceHistory: [] } };
    const p = new MockProvider({ fixtures: /** @type {any} */ (fixtures) });
    expect(await p.getPriceHistory('X', { years: 1 })).toEqual([]);
  });
});
