// @ts-check

/**
 * Enforces abstractness in a base-class constructor (spec §2.5):
 *
 *   constructor() { assertConcrete(new.target, Metric); }
 *
 * @param {Function | undefined} newTarget  `new.target` of the constructor
 * @param {Function} base                   the abstract class
 */
export function assertConcrete(newTarget, base) {
  if (newTarget === base) throw new TypeError(`${base.name} is abstract and cannot be instantiated`);
}
