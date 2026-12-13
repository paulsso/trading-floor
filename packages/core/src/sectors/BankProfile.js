// @ts-check
import { SectorProfile } from './SectorProfile.js';

/** Banks: deposits are raw material, so EV, net debt and FCF metrics don't apply. */
export class BankProfile extends SectorProfile {
  id = 'bank';
  /** @param {string[]} [branchIds] taxonomy branches treated as banks */
  constructor(branchIds = ['banks']) {
    super();
    this.branchIds = branchIds;
  }
  /** @param {import('../analysis/types.js').SectorRef} ref */
  matches(ref) {
    return this.branchIds.includes(/** @type {string} */ (ref.branchId));
  }
  primaryMetrics() {
    return ['pb', 'pe', 'roe', 'dividend_yield'];
  }
  hiddenMetrics() {
    return [
      'ev_ebitda',
      'ev_ebit',
      'ev_sales',
      'net_debt_equity',
      'net_debt_ebitda',
      'p_fcf',
      'fcf_yield',
      'p_nav',
      'nav_discount',
      'p_pme',
    ];
  }
  caveat() {
    return {
      key: 'profile.bank.caveat',
      text: 'Bank: borrowing is the business, so enterprise-value, net-debt and cash-flow metrics are hidden.',
    };
  }
}
