// @ts-check

/** Thrown by abstract methods that a subclass failed to override. */
export class NotImplementedError extends Error {
  /** @param {string} method e.g. 'Metric.compute' */
  constructor(method) {
    super(`${method} is not implemented`);
    this.name = 'NotImplementedError';
  }
}
