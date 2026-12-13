// @ts-check

/** No instrument with this id (or a ticker/name that resolves to none). */
export class UnknownInstrumentError extends Error {
  /** @param {string} instrumentId */
  constructor(instrumentId) {
    super(`Unknown instrument "${instrumentId}".`);
    this.name = 'UnknownInstrumentError';
    this.instrumentId = instrumentId;
  }
}
