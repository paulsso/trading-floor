// @ts-check
import { Metric, na } from '../Metric.js';

/** Disabled until an analyst-estimates source is configured (spec §3.1, §4.4). */
export class PEG extends Metric {
  id = 'peg';
  label = 'PEG';
  /** @type {import('../Metric.js').MetricCategory} */ category = 'earnings';
  formula = 'P/E ÷ (expected EPS growth × 100)';
  description = 'P/E adjusted for expected earnings growth.';
  naWhen = 'no estimates source configured';
  enabled = false;
  compute() {
    return na('no estimates source configured', {});
  }
}
