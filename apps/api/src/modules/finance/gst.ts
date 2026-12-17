import type { AppliedGstRate, FuelType, GstRate } from '@erp/shared-types';

/**
 * The GST rate table and how it applies. Pure functions, unit-tested in test/finance.spec.ts.
 *
 * Prices include GST (ex-showroom prices do). The table holds one rate per model, with optional rows per fuel type
 * (an electric or hybrid version of a model can differ). The seeded rates are ILLUSTRATIVE for the demo, not verified
 * current tax rates; administrators can change them under Finance → GST rates.
 */

/** Used when no row covers a model. Illustrative. */
export const DEFAULT_GST_RATE: AppliedGstRate = { gstRate: 28, cessRate: 0 };

/** The row for the model and fuel type, else the row for the model alone, else the default. */
export function rateFor(rates: GstRate[], model: string, fuelType?: FuelType): AppliedGstRate {
  const forModel = rates.filter((r) => r.model.toLowerCase() === model.toLowerCase());
  const row = (fuelType && forModel.find((r) => r.fuelType === fuelType)) || forModel.find((r) => !r.fuelType);
  return row ? { gstRate: row.gstRate, cessRate: row.cessRate, rateId: row.id } : DEFAULT_GST_RATE;
}

export interface TaxSplit {
  taxable: number;
  gst: number;
  cess: number;
}

/** Splits a GST-inclusive amount into taxable value, GST and cess (whole rupees; they add up to the amount). */
export function taxSplit(inclusive: number, rate: Pick<AppliedGstRate, 'gstRate' | 'cessRate'>): TaxSplit {
  const taxable = Math.round((inclusive * 100) / (100 + rate.gstRate + rate.cessRate));
  const cess = Math.round((taxable * rate.cessRate) / 100);
  // GST takes the rounding difference, so a 0% cess stays at ₹0.
  return { taxable, gst: inclusive - taxable - cess, cess };
}
