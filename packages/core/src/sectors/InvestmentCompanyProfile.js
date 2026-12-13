// @ts-check
import { SectorProfile } from './SectorProfile.js';

/** Investment companies (investmentbolag): valued on net asset value. */
export class InvestmentCompanyProfile extends SectorProfile {
  id = 'investment_company';
  /** @param {string[]} [branchIds] */
  constructor(branchIds = ['investment_companies']) {
    super();
    this.branchIds = branchIds;
  }
  /** @param {import('../analysis/types.js').SectorRef} ref */
  matches(ref) {
    return this.branchIds.includes(/** @type {string} */ (ref.branchId));
  }
  primaryMetrics() {
    return ['p_nav', 'nav_discount', 'dividend_yield'];
  }
  hiddenMetrics() {
    return ['p_pme'];
  }
  lessMeaningfulMetrics() {
    return ['pe', 'earnings_yield', 'ev_ebitda', 'ev_ebit', 'ev_sales', 'ps'];
  }
  caveat() {
    return {
      key: 'profile.investment_company.caveat',
      text: 'Investment company: judge it on its discount to NAV; earnings include value changes on holdings.',
    };
  }
}
