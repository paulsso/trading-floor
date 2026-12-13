// @ts-check

/**
 * Sliding-window limiter: at most `limit` acquisitions in any `windowMs`.
 * Börsdata allows 100 calls / 10 s; we default to 90 for headroom.
 */
export class RateLimiter {
  /**
   * @param {{ limit?: number, windowMs?: number, now?: () => number, sleep?: (ms: number) => Promise<void> }} [options]
   */
  constructor(options = {}) {
    this.limit = options.limit ?? 90;
    this.windowMs = options.windowMs ?? 10_000;
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    /** @type {number[]} */
    this.stamps = [];
    /** Serializes waiters so they are released in order. */
    this.queue = Promise.resolve();
  }

  /** Resolves when a call may be made. */
  acquire() {
    const turn = this.queue.then(() => this.#take());
    this.queue = turn.catch(() => {});
    return turn;
  }

  async #take() {
    for (;;) {
      const now = this.now();
      while (this.stamps.length && this.stamps[0] <= now - this.windowMs) this.stamps.shift();
      if (this.stamps.length < this.limit) {
        this.stamps.push(now);
        return;
      }
      await this.sleep(this.stamps[0] + this.windowMs - now);
    }
  }
}
