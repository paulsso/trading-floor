// @ts-check
import { Registry } from '../registry/Registry.js';
import { DcfModel } from './DcfModel.js';
import { DividendDiscountModel } from './DividendDiscountModel.js';
import { GrahamNumber } from './GrahamNumber.js';

/** @typedef {import('./ValuationModel.js').ValuationModel} ValuationModel */

/**
 * @param {{ dcf: import('./DcfModel.js').DcfDefaults, ddm: import('./DividendDiscountModel.js').DdmDefaults }} defaults
 * @returns {Registry<ValuationModel>}
 */
export function createDefaultModelRegistry(defaults) {
  return /** @type {Registry<ValuationModel>} */ (new Registry('valuation model'))
    .register(new DcfModel(defaults.dcf))
    .register(new DividendDiscountModel(defaults.ddm))
    .register(new GrahamNumber());
}
