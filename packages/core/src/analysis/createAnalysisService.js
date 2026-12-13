// @ts-check
import { createDefaultMetricRegistry } from '../metrics/MetricRegistry.js';
import { createDefaultModelRegistry } from '../valuation/ModelRegistry.js';
import { createDefaultProfileRegistry } from '../sectors/ProfileRegistry.js';
import { SignalEngine } from '../signals/SignalEngine.js';
import { AnalysisService } from './AnalysisService.js';

/**
 * Wires the default registries from injected config (config/domain.json and
 * config/thresholds.json, loaded by the caller; core never reads files).
 *
 * @param {{
 *   provider: import('./AnalysisService.js').ProviderLike,
 *   domain: { signals: any, valueTraps: any, valuation: { dcf: any, ddm: any }, peers: any },
 *   thresholds: import('../signals/SignalEngine.js').Thresholds,
 *   calibratedBands?: import('../signals/SignalEngine.js').CalibratedBands,
 *   clock: () => Date,
 * }} options
 */
export function createAnalysisService({ provider, domain, thresholds, calibratedBands, clock }) {
  return new AnalysisService({
    provider,
    registry: createDefaultMetricRegistry(),
    signals: new SignalEngine({ config: domain.signals, thresholds, calibratedBands }),
    models: createDefaultModelRegistry(domain.valuation),
    profiles: createDefaultProfileRegistry(),
    clock,
    config: { signals: domain.signals, valueTraps: domain.valueTraps, peers: domain.peers },
  });
}
