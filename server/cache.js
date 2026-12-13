// @ts-check
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * TTL cache for upstream responses: in memory, optionally mirrored to disk so
 * restarts don't spend API calls. Concurrent loads of the same key share one
 * upstream call. Failed loads are not cached.
 */
export class TtlCache {
  /**
   * @param {{ dir?: string|null, now?: () => number }} [options]
   */
  constructor(options = {}) {
    this.dir = options.dir ?? null;
    this.now = options.now ?? Date.now;
    /** @type {Map<string, { expires: number, value: unknown }>} */
    this.memory = new Map();
    /** @type {Map<string, Promise<unknown>>} */
    this.inflight = new Map();
    if (this.dir) mkdirSync(this.dir, { recursive: true });
  }

  /**
   * @template T
   * @param {string} key
   * @param {number} ttlMs
   * @param {() => Promise<T>} load
   * @returns {Promise<T>}
   */
  async wrap(key, ttlMs, load) {
    const hit = this.get(key);
    if (hit !== undefined) return /** @type {T} */ (hit);
    const pending = this.inflight.get(key);
    if (pending) return /** @type {Promise<T>} */ (pending);
    const promise = load()
      .then((value) => {
        this.set(key, value, ttlMs);
        return value;
      })
      .finally(() => this.inflight.delete(key));
    this.inflight.set(key, promise);
    return promise;
  }

  /** @param {string} key @returns {unknown} undefined on miss */
  get(key) {
    const now = this.now();
    const mem = this.memory.get(key);
    if (mem && mem.expires > now) return mem.value;
    if (mem) this.memory.delete(key);
    if (!this.dir) return undefined;
    const file = this.#file(key);
    if (!existsSync(file)) return undefined;
    try {
      const entry = JSON.parse(readFileSync(file, 'utf8'));
      if (entry.expires > now) {
        this.memory.set(key, entry);
        return entry.value;
      }
    } catch (err) {
      console.warn(`[cache] unreadable cache file for ${key}`, err);
    }
    return undefined;
  }

  /** @param {string} key @param {unknown} value @param {number} ttlMs */
  set(key, value, ttlMs) {
    const entry = { expires: this.now() + ttlMs, value };
    this.memory.set(key, entry);
    if (!this.dir) return;
    try {
      writeFileSync(this.#file(key), JSON.stringify(entry));
    } catch (err) {
      console.warn(`[cache] could not write cache file for ${key}`, err);
    }
  }

  /** @param {string} key */
  #file(key) {
    return join(/** @type {string} */ (this.dir), `${createHash('sha1').update(key).digest('hex')}.json`);
  }
}
