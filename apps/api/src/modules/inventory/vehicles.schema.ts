import type {
  BodyType,
  CreateVariantRequest,
  CreateVehicleRequest,
  FuelType,
  InspectVehicleRequest,
  ReceiveVehicleRequest,
  StockState,
  Transmission,
  UpdateVehicleRequest,
} from '@erp/shared-types';
import type { Schema } from '../../common/validation/schema';

/**
 * Request schemas for /api/inventory. Vehicle status is not a field of any of them: it changes only through
 * receive and inspect here, and through Sales allocation, cancellation and delivery.
 */

export const FUEL_TYPES: readonly FuelType[] = ['petrol', 'diesel', 'cng', 'electric', 'hybrid'];
export const TRANSMISSIONS: readonly Transmission[] = ['manual', 'automatic'];
export const BODY_TYPES: readonly BodyType[] = ['hatchback', 'sedan', 'suv', 'mpv'];
export const STOCK_STATES: readonly StockState[] = [
  'incoming',
  'awaiting_inspection',
  'inspection_failed',
  'available',
  'reserved',
  'delivered',
];

const MAX_AMOUNT = 10_00_00_000;

export const variantSchema: Schema<CreateVariantRequest> = {
  manufacturer: { type: 'string', maxLength: 60 },
  model: { type: 'string', maxLength: 60 },
  variant: { type: 'string', maxLength: 60 },
  bodyType: { type: 'enum', values: BODY_TYPES, label: 'Body type' },
  fuelType: { type: 'enum', values: FUEL_TYPES, label: 'Fuel type' },
  transmission: { type: 'enum', values: TRANSMISSIONS },
  colours: { type: 'list', minItems: 1, maxItems: 20, maxLength: 40 },
  exShowroomPrice: { type: 'number', integer: true, min: 1, max: MAX_AMOUNT, label: 'Ex-showroom price' },
  engine: { type: 'string', maxLength: 100, optional: true },
  powerBhp: { type: 'number', integer: true, min: 1, max: 2000, label: 'Power (bhp)', optional: true },
  mileage: { type: 'string', maxLength: 60, label: 'Mileage or range', optional: true },
  seatingCapacity: { type: 'number', integer: true, min: 1, max: 12, label: 'Seating capacity' },
  active: { type: 'boolean', optional: true },
  notes: { type: 'string', maxLength: 1000, optional: true },
};

const identity = {
  vin: { type: 'string', format: 'vin', label: 'VIN' },
  engineNumber: { type: 'string', minLength: 6, maxLength: 30, label: 'Engine number' },
  colour: { type: 'string', maxLength: 40 },
} as const;

export const createVehicleSchema: Schema<CreateVehicleRequest> = {
  ...identity,
  variantId: { type: 'string', label: 'Model and variant' },
  manufacturerRef: { type: 'string', maxLength: 60, label: 'Manufacturer reference', optional: true },
  purchasePrice: { type: 'number', integer: true, min: 1, max: MAX_AMOUNT, label: 'Purchase price', optional: true },
  expectedOn: { type: 'string', format: 'date', label: 'Expected arrival', optional: true },
  receivedOn: { type: 'string', format: 'date', label: 'Arrival date', optional: true },
  notes: { type: 'string', maxLength: 1000, optional: true },
};

export const updateVehicleSchema: Schema<UpdateVehicleRequest> = {
  vin: { ...identity.vin, optional: true },
  engineNumber: { ...identity.engineNumber, optional: true },
  colour: { ...identity.colour, optional: true },
  manufacturerRef: { type: 'string', maxLength: 60, label: 'Manufacturer reference', optional: true },
  purchasePrice: { type: 'number', integer: true, min: 1, max: MAX_AMOUNT, label: 'Purchase price', optional: true },
  expectedOn: { type: 'string', format: 'date', label: 'Expected arrival', optional: true },
  notes: { type: 'string', maxLength: 1000, optional: true },
};

export const receiveVehicleSchema: Schema<ReceiveVehicleRequest> = {
  receivedOn: { type: 'string', format: 'date', label: 'Arrival date' },
  notes: { type: 'string', maxLength: 1000, optional: true },
};

export const inspectVehicleSchema: Schema<InspectVehicleRequest> = {
  result: { type: 'enum', values: ['passed', 'failed'] },
  inspectedOn: { type: 'string', format: 'date', label: 'Inspection date' },
  notes: { type: 'string', maxLength: 1000, optional: true },
};

export interface VehicleQuery {
  search?: string;
  state?: StockState;
  variantId?: string;
  model?: string;
}

export const vehicleQuerySchema: Schema<VehicleQuery> = {
  search: { type: 'string', maxLength: 100, optional: true },
  state: { type: 'enum', values: STOCK_STATES, optional: true },
  variantId: { type: 'string', optional: true },
  model: { type: 'string', maxLength: 60, optional: true },
};

export interface VariantQuery {
  search?: string;
  /** "true" lists active variants only. */
  active?: 'true' | 'false';
}

export const variantQuerySchema: Schema<VariantQuery> = {
  search: { type: 'string', maxLength: 100, optional: true },
  active: { type: 'enum', values: ['true', 'false'], optional: true },
};
