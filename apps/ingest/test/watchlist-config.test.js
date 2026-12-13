import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { z } from 'zod/v4';
import { isValidIsin } from '@tf/core';

const watchlist = JSON.parse(
  readFileSync(new URL('../../../config/watchlist.json', import.meta.url), 'utf8'),
);

const instrument = z
  .object({
    ticker: z.string().regex(/^[\p{Lu}0-9 &.-]{1,20}$/u),
    name: z.string().min(1),
    isin: z.string().refine(isValidIsin, 'invalid ISIN'),
    lei: z.string().regex(/^[A-Z0-9]{18}[0-9]{2}$/),
    mic: z.literal('XSTO'),
    currency: z.literal('SEK'),
    avanzaOrderbookId: z.string().regex(/^\d+$/),
    yahooSymbol: z.string().regex(/^[A-Z0-9-]+\.ST$/),
    mfnSlug: z.string().regex(/^[a-z0-9-]+$/),
  })
  .strict();

describe('config/watchlist.json', () => {
  it('is valid and holds Volvo, Ericsson and Saab B shares', () => {
    const parsed = z.object({ _comment: z.string(), instruments: z.array(instrument) }).parse(watchlist);
    expect(parsed.instruments.map((i) => i.ticker)).toEqual(['VOLV B', 'ERIC B', 'SAAB B']);
  });

  it('has unique identifiers', () => {
    for (const key of ['ticker', 'isin', 'lei', 'avanzaOrderbookId', 'yahooSymbol', 'mfnSlug']) {
      const values = watchlist.instruments.map((i) => i[key]);
      expect(new Set(values).size).toBe(values.length);
    }
  });
});
