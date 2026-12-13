import { describe, it, expect, vi } from 'vitest';
import { Watchlist, MAX_WATCHLIST_SIZE } from '../../../src/app/Watchlist.js';
import { loadWatchlist, saveWatchlist, WATCHLIST_KEY } from '../../../src/app/watchlistStorage.js';
import { loadWatchlistRows } from '../../../src/app/watchlistRows.js';
import { MockProvider } from '../../../src/data/MockProvider.js';

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    map,
  };
}

describe('Watchlist', () => {
  it('normalizes and dedupes tickers, keeping order', () => {
    const w = new Watchlist(['volv-b', 'ERIC', 'VOLV B', '', 'atco a']);
    expect(w.tickers).toEqual(['VOLV B', 'ERIC', 'ATCO A']);
    expect(w.size).toBe(3);
  });

  it('add returns a new list and is a no-op for duplicates', () => {
    const a = new Watchlist(['ERIC']);
    const b = a.add('volv b');
    expect(a.tickers).toEqual(['ERIC']);
    expect(b.tickers).toEqual(['ERIC', 'VOLV B']);
    expect(b.add('VOLV-B')).toBe(b);
    expect(b.has('volv_b')).toBe(true);
  });

  it('rejects empty tickers and enforces the size limit', () => {
    expect(() => new Watchlist().add('  ')).toThrow(TypeError);
    const full = new Watchlist(['A', 'B'], { max: 2 });
    expect(full.isFull).toBe(true);
    expect(() => full.add('C')).toThrow(/full/);
    expect(new Watchlist().max).toBe(MAX_WATCHLIST_SIZE);
  });

  it('truncates oversized input to the limit', () => {
    expect(new Watchlist(['A', 'B', 'C'], { max: 2 }).tickers).toEqual(['A', 'B']);
  });

  it('removes tickers', () => {
    const w = new Watchlist(['A', 'B']);
    expect(w.remove('a').tickers).toEqual(['B']);
    expect(w.remove('Z')).toBe(w);
  });

  it('moves tickers with clamped positions', () => {
    const w = new Watchlist(['A', 'B', 'C']);
    expect(w.move('C', 0).tickers).toEqual(['C', 'A', 'B']);
    expect(w.move('A', 99).tickers).toEqual(['B', 'C', 'A']);
    expect(w.move('B', -5).tickers).toEqual(['B', 'A', 'C']);
    expect(w.move('Z', 0)).toBe(w);
  });

  it('serializes to a plain array and the list is frozen', () => {
    const w = new Watchlist(['A']);
    expect(JSON.stringify(w)).toBe('["A"]');
    expect(Object.isFrozen(w.tickers)).toBe(true);
  });
});

describe('watchlist storage', () => {
  it('round-trips through storage', () => {
    const storage = memoryStorage();
    expect(saveWatchlist(new Watchlist(['VOLV B', 'ERIC']), storage)).toBe(true);
    expect(storage.map.get(WATCHLIST_KEY)).toBe('["VOLV B","ERIC"]');
    expect(loadWatchlist(storage).tickers).toEqual(['VOLV B', 'ERIC']);
  });

  it('returns an empty list for missing, corrupt or non-array data', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(loadWatchlist(memoryStorage()).size).toBe(0);
    expect(loadWatchlist(memoryStorage({ [WATCHLIST_KEY]: '{oops' })).size).toBe(0);
    expect(loadWatchlist(memoryStorage({ [WATCHLIST_KEY]: '{"a":1}' })).size).toBe(0);
    expect(loadWatchlist(memoryStorage({ [WATCHLIST_KEY]: '["A", 3, null]' })).tickers).toEqual(['A']);
    warn.mockRestore();
  });

  it('never throws when storage is unavailable or failing', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const broken = {
      getItem() {
        throw new Error('denied');
      },
      setItem() {
        throw new Error('quota');
      },
      removeItem() {},
    };
    expect(loadWatchlist(broken).size).toBe(0);
    expect(saveWatchlist(new Watchlist(['A']), broken)).toBe(false);
    expect(loadWatchlist(null).size).toBe(0);
    expect(saveWatchlist(new Watchlist(['A']), null)).toBe(false);
    warn.mockRestore();
  });

  it('uses global localStorage by default', () => {
    const storage = memoryStorage();
    vi.stubGlobal('localStorage', storage);
    saveWatchlist(new Watchlist(['A']));
    expect(loadWatchlist().tickers).toEqual(['A']);
    vi.unstubAllGlobals();
  });
});

describe('loadWatchlistRows', () => {
  const provider = new MockProvider();

  it('returns rows in watchlist order with one batched quote call', async () => {
    const spy = vi.spyOn(provider, 'getQuotes');
    const rows = await loadWatchlistRows(provider, new Watchlist(['STAL B', 'NOPE', 'NVRK B']));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(rows.map((r) => r.ticker)).toEqual(['STAL B', 'NOPE', 'NVRK B']);
    expect(rows[0].quote?.price).toBeGreaterThan(0);
    expect(rows[1].quote).toBeNull();
  });

  it('skips the call for an empty watchlist', async () => {
    const spy = vi.spyOn(provider, 'getQuotes');
    spy.mockClear();
    expect(await loadWatchlistRows(provider, new Watchlist())).toEqual([]);
    expect(spy).not.toHaveBeenCalled();
  });
});
