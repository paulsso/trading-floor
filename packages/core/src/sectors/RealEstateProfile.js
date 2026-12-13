// @ts-check
import { SectorProfile } from './SectorProfile.js';

/** Real estate: NAV, leverage and earnings from property management. */
export class RealEstateProfile extends SectorProfile {
  id = 'real_estate';
  /** @param {string[]} [sectorIds] */
  constructor(sectorIds = ['real_estate']) {
    super();
    this.sectorIds = sectorIds;
  }
  /** @param {import('../analysis/types.js').SectorRef} ref */
  matches(ref) {
    return this.sectorIds.includes(ref.sectorId);
  }
  primaryMetrics() {
    return ['p_nav', 'pb', 'net_debt_equity', 'dividend_yield', 'p_pme'];
  }
  lessMeaningfulMetrics() {
    return ['pe', 'earnings_yield'];
  }
  caveat() {
    return {
      key: 'profile.real_estate.caveat',
      text: 'Real estate: P/E is distorted by unrealized property value changes; use NAV and earnings from property management.',
    };
  }
}
