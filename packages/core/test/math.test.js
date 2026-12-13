import { describe, it, expect } from 'vitest';
import {
  isFiniteNumber,
  safeDivide,
  clamp,
  mean,
  median,
  stdDev,
  percentile,
  percentileRank,
  cagr,
  finite,
} from '../src/index.js';

describe('safe', () => {
  it('isFiniteNumber accepts only finite numbers', () => {
    expect([1, 0, -2.5].every(isFiniteNumber)).toBe(true);
    expect([NaN, Infinity, '1', null, undefined].some(isFiniteNumber)).toBe(false);
  });

  it('safeDivide returns null for missing inputs and zero denominators', () => {
    expect(safeDivide(10, 4)).toBe(2.5);
    expect(safeDivide(1, 0)).toBeNull();
    expect(safeDivide(null, 2)).toBeNull();
    expect(safeDivide(1, NaN)).toBeNull();
    expect(safeDivide(Number.MAX_VALUE, Number.MIN_VALUE)).toBeNull();
  });

  it('clamp', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
    expect(clamp(2, 0, 3)).toBe(2);
  });
});

describe('stats', () => {
  it('median of odd and even lengths; empty → null', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeNull();
    expect(median([null, NaN])).toBeNull();
  });

  it('mean and population standard deviation', () => {
    expect(mean([2, 4, 4, 4, 5, 5, 7, 9])).toBe(5);
    expect(stdDev([2, 4, 4, 4, 5, 5, 7, 9])).toBe(2);
    expect(mean([])).toBeNull();
    expect(stdDev([])).toBeNull();
  });

  it('percentile interpolates and clamps p', () => {
    expect(percentile([1, 2, 3, 4, 5], 50)).toBe(3);
    expect(percentile([1, 2, 3, 4], 25)).toBeCloseTo(1.75);
    expect(percentile([1, 2, 3], 150)).toBe(3);
    expect(percentile([], 50)).toBeNull();
  });

  it('percentileRank: lowest 0, highest 100, ties count half', () => {
    expect(percentileRank([1, 2, 3, 4, 5], 1)).toBe(0);
    expect(percentileRank([1, 2, 3, 4, 5], 5)).toBe(100);
    expect(percentileRank([1, 2, 3, 4, 5], 3)).toBe(50);
    expect(percentileRank([2, 2, 2], 2)).toBe(50);
    expect(percentileRank([1], 1)).toBeNull();
    expect(percentileRank([1, 2], NaN)).toBeNull();
  });

  it('cagr needs positive ends', () => {
    expect(cagr(100, 121, 2)).toBeCloseTo(0.1);
    expect(cagr(-1, 2, 2)).toBeNull();
    expect(cagr(1, 2, 0)).toBeNull();
  });

  it('finite drops non-numbers', () => {
    expect(finite([1, null, NaN, 2, undefined])).toEqual([1, 2]);
  });
});
