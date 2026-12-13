// @ts-check
import { CachedProvider } from './CachedProvider.js';
import { HttpProvider } from './HttpProvider.js';
import { MockProvider } from './MockProvider.js';

/**
 * Picks the data provider from VITE_DATA_PROVIDER ('mock' | 'http').
 * Mock is the default so the app runs with no API key.
 * @param {string} [kind]
 */
export function createProvider(kind = import.meta.env?.VITE_DATA_PROVIDER ?? 'mock') {
  const inner = kind === 'http' ? new HttpProvider() : new MockProvider();
  return new CachedProvider(inner);
}
