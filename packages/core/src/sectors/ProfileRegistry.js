// @ts-check
import { Registry } from '../registry/Registry.js';
import { InvestmentCompanyProfile } from './InvestmentCompanyProfile.js';
import { RealEstateProfile } from './RealEstateProfile.js';
import { BankProfile } from './BankProfile.js';
import { DefaultProfile } from './DefaultProfile.js';

/** @typedef {import('./SectorProfile.js').SectorProfile} SectorProfile */

/**
 * Ordered profiles; the first whose matches() is true wins, so the default
 * profile must be registered last.
 * @extends {Registry<SectorProfile>}
 */
export class ProfileRegistry extends Registry {
  constructor() {
    super('sector profile');
  }

  /** @param {import('../analysis/types.js').SectorRef} sectorRef @returns {SectorProfile} */
  resolve(sectorRef) {
    const profile = this.list().find((p) => p.matches(sectorRef));
    if (!profile) throw new Error('No sector profile matched; register DefaultProfile last.');
    return profile;
  }
}

export function createDefaultProfileRegistry() {
  return new ProfileRegistry()
    .register(new InvestmentCompanyProfile())
    .register(new RealEstateProfile())
    .register(new BankProfile())
    .register(new DefaultProfile());
}
