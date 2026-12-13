// @ts-check
import { Metric, na } from '../Metric.js';

/** Disabled until an analyst-estimates source is configured (spec §3.1, §4.4). */
export class ForwardPE extends Metric {
  id = 'forward_pe';
  label = 'Forward P/E';
  /** @type {import('../Metric.js').MetricCategory} */ category = 'earnings';
  formula = 'price ÷ forward EPS';
  description = 'Price relative to next year’s expected earnings.';
  naWhen = 'no estimates source configured';
  enabled = false;
  compute() {
    return na('no estimates source configured', {});
  }
}
