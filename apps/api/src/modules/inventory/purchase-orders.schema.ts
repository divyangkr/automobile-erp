import type {
  AllocateUnitsRequest,
  CancelPurchaseOrderRequest,
  CreatePurchaseOrderRequest,
  DispatchUnitRequest,
  PlacePurchaseOrderRequest,
  PurchaseOrderLineInput,
  PurchaseOrderStatus,
  UpdateUnitRequest,
} from '@erp/shared-types';
import { validate, type Schema } from '../../common/validation/schema';
import { ValidationException } from '../../common/validation/validation.exception';

/** Request schemas for /api/inventory/purchase-orders. Order lines are a list of objects, checked one by one. */

const MAX_AMOUNT = 10_00_00_000;
export const MAX_LINES = 20;
/** Most vehicles on one line, and most allocated in one request. */
export const MAX_QUANTITY = 50;

type OrderHeader = Omit<CreatePurchaseOrderRequest, 'lines'>;

const headerSchema: Schema<OrderHeader> = {
  manufacturer: { type: 'string', maxLength: 60, optional: true },
  expectedDeliveryDate: { type: 'string', format: 'date', label: 'Expected delivery', optional: true },
  notes: { type: 'string', maxLength: 1000, optional: true },
};

const lineSchema: Schema<PurchaseOrderLineInput> = {
  variantId: { type: 'string', label: 'Model and variant' },
  colour: { type: 'string', maxLength: 40 },
  quantity: { type: 'number', integer: true, min: 1, max: MAX_QUANTITY },
  unitCost: { type: 'number', integer: true, min: 1, max: MAX_AMOUNT, label: 'Unit cost', optional: true },
};

/** Validates a new order ('create') or a change to a draft ('update'); line errors are named "lines.<n>.<field>". */
export function parsePurchaseOrder(input: unknown, mode: 'create'): CreatePurchaseOrderRequest;
export function parsePurchaseOrder(input: unknown, mode: 'update'): Partial<CreatePurchaseOrderRequest>;
export function parsePurchaseOrder(input: unknown, mode: 'create' | 'update'): Partial<CreatePurchaseOrderRequest> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw ValidationException.forField('body', 'The request body must be a JSON object');
  }
  const { lines, ...rest } = input as Record<string, unknown>;
  if (mode === 'update' && lines === null) throw ValidationException.forField('lines', 'Add at least one vehicle to order');
  let header: Partial<OrderHeader> = {};
  if (mode === 'create') header = validate(headerSchema, rest, 'create');
  else if (Object.keys(rest).length > 0) header = validate(headerSchema, rest, 'update');
  if (lines === undefined) {
    if (mode === 'create') throw ValidationException.forField('lines', 'Add at least one vehicle to order');
    if (Object.keys(rest).length === 0) throw ValidationException.forField('body', 'Provide at least one field to update');
    return header;
  }
  if (!Array.isArray(lines) || lines.length === 0) throw ValidationException.forField('lines', 'Add at least one vehicle to order');
  if (lines.length > MAX_LINES) throw ValidationException.forField('lines', `An order can have up to ${MAX_LINES} lines`);
  const errors: { field: string; message: string }[] = [];
  const parsed: PurchaseOrderLineInput[] = [];
  lines.forEach((line, index) => {
    try {
      parsed.push(validate(lineSchema, line, 'create'));
    } catch (error) {
      if (!(error instanceof ValidationException)) throw error;
      for (const d of error.details) errors.push({ field: `lines.${index}.${d.field}`, message: `Line ${index + 1}: ${d.message}` });
    }
  });
  if (errors.length > 0) throw new ValidationException(errors);
  return { ...header, lines: parsed };
}

export const placeOrderSchema: Schema<PlacePurchaseOrderRequest> = {
  orderDate: { type: 'string', format: 'date', label: 'Order date' },
  expectedDeliveryDate: { type: 'string', format: 'date', label: 'Expected delivery', optional: true },
};

export const cancelOrderSchema: Schema<CancelPurchaseOrderRequest> = {
  reason: { type: 'string', maxLength: 500 },
};

export const allocateUnitsSchema: Schema<AllocateUnitsRequest> = {
  lineId: { type: 'number', integer: true, min: 1, label: 'Line' },
  allocatedOn: { type: 'string', format: 'date', label: 'Allocation date' },
  quantity: { type: 'number', integer: true, min: 1, max: MAX_QUANTITY, optional: true },
  vins: { type: 'list', maxItems: MAX_QUANTITY, maxLength: 17, label: 'VINs', optional: true },
};

const vinSchema: Schema<{ vin: string }> = { vin: { type: 'string', format: 'vin', label: 'VIN' } };

/** Each VIN in a list in the standard format, upper case; errors are named "vins". */
export function checkVins(vins: string[]): string[] {
  return vins.map((vin) => {
    try {
      return validate(vinSchema, { vin }, 'create').vin;
    } catch {
      throw ValidationException.forField('vins', `${vin} is not a valid VIN (17 letters or digits, no I, O or Q)`);
    }
  });
}

export const updateUnitSchema: Schema<UpdateUnitRequest> = {
  vin: { type: 'string', format: 'vin', label: 'VIN', optional: true },
  engineNumber: { type: 'string', minLength: 6, maxLength: 30, label: 'Engine number', optional: true },
};

export const dispatchUnitSchema: Schema<DispatchUnitRequest> = {
  vin: { type: 'string', format: 'vin', label: 'VIN' },
  engineNumber: { type: 'string', minLength: 6, maxLength: 30, label: 'Engine number' },
  dispatchedOn: { type: 'string', format: 'date', label: 'Dispatch date' },
  expectedOn: { type: 'string', format: 'date', label: 'Expected arrival', optional: true },
  dispatchRef: { type: 'string', maxLength: 60, label: 'Dispatch reference', optional: true },
};

export interface PurchaseOrderQuery {
  search?: string;
  status?: PurchaseOrderStatus;
}

export const purchaseOrderQuerySchema: Schema<PurchaseOrderQuery> = {
  search: { type: 'string', maxLength: 100, optional: true },
  status: { type: 'enum', values: ['draft', 'placed', 'cancelled'], optional: true },
};
