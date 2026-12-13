// @ts-check
import { assertConcrete } from '../abstract.js';
import { RatioMetric } from './RatioMetric.js';

/**
 * An inverse ratio where higher means cheaper (spec §4.3). A negative
 * numerator (e.g. a loss) is allowed and flagged.
 * @abstract
 */
export class YieldMetric extends RatioMetric {
  /** @type {import('./Metric.js').MetricDirection} */ direction = 'higherIsCheaper';
  /** @type {import('./Metric.js').MetricFormat} */ format = 'percent';

  constructor() {
    super();
    assertConcrete(new.target, YieldMetric);
  }
}
