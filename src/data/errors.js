// @ts-check

/** Base class for every data-layer failure; `message` is safe to show in the UI. */
export class DataError extends Error {
  /**
   * @param {string} message
   * @param {{ cause?: unknown }} [options]
   */
  constructor(message, options) {
    super(message, options);
    this.name = new.target.name;
  }
}

export class UnknownTickerError extends DataError {
  /** @param {string} ticker */
  constructor(ticker) {
    super(`Unknown ticker "${ticker}". Check the symbol, e.g. "VOLV B".`);
    this.ticker = ticker;
  }
}

export class RateLimitError extends DataError {
  /** @param {number|null} [retryAfterSeconds] */
  constructor(retryAfterSeconds = null) {
    super(
      retryAfterSeconds
        ? `Data provider rate limit reached. Try again in ${retryAfterSeconds} s.`
        : 'Data provider rate limit reached. Try again shortly.',
    );
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class NetworkError extends DataError {
  /** @param {string} [detail] @param {{ cause?: unknown }} [options] */
  constructor(detail = 'Could not reach the data service.', options) {
    super(detail, options);
  }
}

export class ProviderError extends DataError {
  /** @param {string} message @param {{ status?: number, cause?: unknown }} [options] */
  constructor(message, options = {}) {
    super(message, options);
    this.status = options.status ?? null;
  }
}

export class NotImplementedError extends Error {
  /** @param {string} method */
  constructor(method) {
    super(`${method} is not implemented`);
    this.name = 'NotImplementedError';
  }
}
