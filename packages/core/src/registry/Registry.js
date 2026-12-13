// @ts-check

/**
 * Ordered registry keyed by `id` (spec §2.5): deterministic insertion order,
 * duplicate ids rejected.
 * @template {{ id: string }} T
 */
export class Registry {
  /** @param {string} kind used in error messages, e.g. 'metric' */
  constructor(kind) {
    this.kind = kind;
    /** @type {Map<string, T>} */
    this.items = new Map();
  }

  /** @param {T} item @returns {this} */
  register(item) {
    if (!item?.id) throw new TypeError(`${this.kind} must have an id`);
    if (this.items.has(item.id)) throw new Error(`Duplicate ${this.kind} id "${item.id}"`);
    this.items.set(item.id, item);
    return this;
  }

  /** @param {string} id @returns {T|undefined} */
  get(id) {
    return this.items.get(id);
  }

  /** @param {string} id @returns {T} */
  require(id) {
    const item = this.items.get(id);
    if (!item) throw new RangeError(`Unknown ${this.kind} "${id}"`);
    return item;
  }

  /** @param {string} id */
  has(id) {
    return this.items.has(id);
  }

  /** @returns {T[]} */
  list() {
    return [...this.items.values()];
  }

  /** @returns {string[]} */
  ids() {
    return [...this.items.keys()];
  }
}
