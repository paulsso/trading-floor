import { describe, it, expect } from 'vitest';
import { normalizeTicker, isValidTicker, normalizeName, resolveInstrument, rankFuzzy } from '../src/index.js';

const instruments = [
  { instrumentId: 'volv-b', ticker: 'VOLV B', name: 'AB Volvo', isin: 'SE0000115446' },
  { instrumentId: 'volv-a', ticker: 'VOLV A', name: 'AB Volvo', isin: 'SE0000115420' },
  { instrumentId: 'eric-b', ticker: 'ERIC B', name: 'Telefonaktiebolaget LM Ericsson', isin: 'SE0000108656' },
  { instrumentId: 'saab-b', ticker: 'SAAB B', name: 'Saab AB', isin: 'SE0021921269' },
  { instrumentId: 'stal-b', ticker: 'STÅL B', name: 'Stålfors AB', isin: null },
];

describe('normalizeTicker (spec §5.1)', () => {
  it.each([
    ['volv-b', 'VOLV B'],
    ['VOLV.B', 'VOLV B'],
    ['volv b', 'VOLV B'],
    ['volv_b', 'VOLV B'],
    ['  volv   b ', 'VOLV B'],
    ['stål b', 'STÅL B'],
    ['äö', 'ÄÖ'],
  ])('%s → %s', (input, expected) => {
    expect(normalizeTicker(input)).toBe(expected);
  });

  it('validates after normalization', () => {
    expect(isValidTicker('volv-b')).toBe(true);
    expect(isValidTicker('stål b')).toBe(true);
    expect(isValidTicker('VOLV/B')).toBe(false);
    expect(isValidTicker('')).toBe(false);
    expect(normalizeTicker(null)).toBe('');
  });

  it('normalizeName strips legal forms and punctuation', () => {
    expect(normalizeName('Saab AB (publ)')).toBe('saab');
    expect(normalizeName('Aktiebolaget Volvo')).toBe('volvo');
    expect(normalizeName(undefined)).toBe('');
  });
});

describe('resolveInstrument', () => {
  it('"volv-b" | "VOLV.B" | "volv b" → VOLV B', () => {
    for (const q of ['volv-b', 'VOLV.B', 'volv b']) {
      expect(resolveInstrument(q, instruments)).toMatchObject({
        match: { instrumentId: 'volv-b' },
        method: 'ticker',
      });
    }
  });

  it('"volvo" → candidates (A and B), no match', () => {
    const r = resolveInstrument('volvo', instruments);
    expect(r.match).toBeNull();
    expect(r.candidates.map((c) => c.ticker)).toEqual(['VOLV A', 'VOLV B']);
    expect(r.method).toBe('fuzzy');
  });

  it('ISIN → instrument', () => {
    expect(resolveInstrument('se0021921269', instruments)).toMatchObject({
      match: { ticker: 'SAAB B' },
      method: 'isin',
    });
  });

  it('exact name resolves; a single fuzzy hit resolves', () => {
    expect(resolveInstrument('Saab AB', instruments)).toMatchObject({
      match: { ticker: 'SAAB B' },
      method: 'name',
    });
    expect(resolveInstrument('ericss', instruments)).toMatchObject({
      match: { ticker: 'ERIC B' },
      method: 'fuzzy',
    });
  });

  it('Å/Ä/Ö preserved', () => {
    expect(resolveInstrument('stål-b', instruments).match?.instrumentId).toBe('stal-b');
    expect(resolveInstrument('stålfors', instruments).match?.instrumentId).toBe('stal-b');
  });

  it('nothing found or empty input', () => {
    expect(resolveInstrument('zzz', instruments)).toEqual({ match: null, candidates: [], method: null });
    expect(resolveInstrument('  ', instruments)).toEqual({ match: null, candidates: [], method: null });
  });

  it('caps candidates at the limit', () => {
    const many = Array.from({ length: 9 }, (_, i) => ({
      instrumentId: `x${i}`,
      ticker: `AB${i}`,
      name: `Alpha ${i}`,
      isin: null,
    }));
    expect(resolveInstrument('alpha', many).candidates).toHaveLength(5);
    expect(resolveInstrument('alpha', many, { limit: 2 }).candidates).toHaveLength(2);
  });

  it('rankFuzzy orders ticker prefix before name matches', () => {
    expect(rankFuzzy('s', instruments).map((i) => i.ticker)).toEqual(['SAAB B', 'STÅL B', 'ERIC B']);
    expect(rankFuzzy('', instruments)).toEqual([]);
    expect(rankFuzzy('lm', instruments).map((i) => i.ticker)).toEqual(['ERIC B']);
  });
});
