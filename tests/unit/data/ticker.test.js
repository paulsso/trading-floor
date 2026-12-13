import { describe, it, expect } from 'vitest';
import { normalizeTicker } from '../../../src/data/ticker.js';

describe('normalizeTicker', () => {
  it.each([
    ['VOLV B', 'VOLV B'],
    ['volv b', 'VOLV B'],
    ['VOLV-B', 'VOLV B'],
    ['volv_b', 'VOLV B'],
    ['VOLV.B', 'VOLV B'],
    ['VOLV-B.ST', 'VOLV B'],
    ['  volv   b ', 'VOLV B'],
    ['ERIC', 'ERIC'],
    ['', ''],
  ])('%j → %j', (input, expected) => {
    expect(normalizeTicker(input)).toBe(expected);
  });

  it('treats null/undefined as empty', () => {
    expect(normalizeTicker(/** @type {any} */ (null))).toBe('');
    expect(normalizeTicker(/** @type {any} */ (undefined))).toBe('');
  });
});
