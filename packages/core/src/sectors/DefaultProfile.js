// @ts-check
import { SectorProfile } from './SectorProfile.js';

/** Everything else: all metrics, every valuation metric counts. */
export class DefaultProfile extends SectorProfile {
  id = 'default';
  matches() {
    return true;
  }
  /** @param {import('../metrics/MetricRegistry.js').MetricRegistry} registry */
  primaryMetrics(registry) {
    return registry
      .list()
      .filter((m) => m.isValuation && m.category !== 'sector')
      .map((m) => m.id);
  }
  hiddenMetrics() {
    return ['p_nav', 'nav_discount', 'p_pme'];
  }
}
