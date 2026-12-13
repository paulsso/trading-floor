import { describe, it, expect } from 'vitest';
import { isValidIsin } from '../src/index.js';

describe('isValidIsin', () => {
  it.each(['SE0000115446', 'SE0000108656', 'SE0021921269', 'SE0000148884', 'US0378331005', 'GB0002634946'])(
    'accepts %s',
    (isin) => {
      expect(isValidIsin(isin)).toBe(true);
    },
  );

  it.each([
    ['wrong check digit', 'SE0000115447'],
    ['lower case', 'se0000115446'],
    ['too short', 'SE000011544'],
    ['bad country', '1E0000115446'],
    ['letter check digit', 'SE000011544X'],
    ['empty', ''],
  ])('rejects %s', (_label, isin) => {
    expect(isValidIsin(isin)).toBe(false);
  });

  it('rejects non-strings', () => {
    expect(isValidIsin(/** @type {any} */ (null))).toBe(false);
  });
});
