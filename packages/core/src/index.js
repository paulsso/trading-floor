// @ts-check
/**
 * @tf/core: pure domain logic. No DOM, network, filesystem or DB access, and
 * no Date.now(): inject a clock (spec §2.3). Enforced by ESLint.
 */
export { DISCLAIMER } from './disclaimer.js';
export { NotImplementedError } from './errors/NotImplementedError.js';
export { UnknownInstrumentError } from './errors/UnknownInstrumentError.js';
export { assertConcrete } from './abstract.js';
export { ConfigError } from './config/ConfigError.js';
export { parseConfig } from './config/parseConfig.js';
export { redact } from './text/redact.js';
export { isValidIsin } from './text/isin.js';
export {
  normalizeTicker,
  isValidTicker,
  normalizeName,
  resolveInstrument,
  rankFuzzy,
} from './text/ticker.js';

export { isFiniteNumber, safeDivide, clamp } from './math/safe.js';
export { mean, median, stdDev, percentile, percentileRank, cagr, finite } from './math/stats.js';

export { fact, derivedFact, valueOf, MISSING } from './facts/factValue.js';
export { deriveConcepts } from './facts/derive.js';

export { Registry } from './registry/Registry.js';
export { Metric, VALUATION_DIRECTIONS } from './metrics/Metric.js';
export { RatioMetric } from './metrics/RatioMetric.js';
export { YieldMetric } from './metrics/YieldMetric.js';
export { MetricRegistry, createDefaultMetricRegistry } from './metrics/MetricRegistry.js';

export { ValuationModel, marginOfSafety } from './valuation/ValuationModel.js';
export { DcfModel, dcfPerShare } from './valuation/DcfModel.js';
export { DividendDiscountModel } from './valuation/DividendDiscountModel.js';
export { GrahamNumber } from './valuation/GrahamNumber.js';
export { createDefaultModelRegistry } from './valuation/ModelRegistry.js';

export { SectorProfile } from './sectors/SectorProfile.js';
export { DefaultProfile } from './sectors/DefaultProfile.js';
export { BankProfile } from './sectors/BankProfile.js';
export { InvestmentCompanyProfile } from './sectors/InvestmentCompanyProfile.js';
export { RealEstateProfile } from './sectors/RealEstateProfile.js';
export { ProfileRegistry, createDefaultProfileRegistry } from './sectors/ProfileRegistry.js';

export { SignalEngine, ordinal } from './signals/SignalEngine.js';
export { valueTrapFlags } from './signals/valueTraps.js';

export { AnalysisService, annualSnapshot } from './analysis/AnalysisService.js';
export { createAnalysisService } from './analysis/createAnalysisService.js';
