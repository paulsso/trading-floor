// @ts-check
import { DataProvider } from '../../src/data/DataProvider.js';
import { NotImplementedError } from '../../src/data/errors.js';

/**
 * Server-side adapter for one upstream market-data API. It implements the same
 * DataProvider contract the browser uses (returning provider-neutral shapes),
 * plus search and status. Adding an upstream = one new subclass registered in
 * server/providers/index.js; no frontend changes.
 * @abstract
 */
export class UpstreamProvider extends DataProvider {
  constructor() {
    super();
    if (new.target === UpstreamProvider) throw new TypeError('UpstreamProvider is abstract');
  }

  /** @returns {string} */
  get name() {
    throw new NotImplementedError('name');
  }

  /**
   * @param {string} _query
   * @returns {Promise<Array<{ ticker: string, name: string }>>}
   */
  async search(_query) {
    throw new NotImplementedError('search');
  }

  /** @returns {Record<string, unknown>} usage stats for /api/health (never secrets) */
  status() {
    return {};
  }
}
