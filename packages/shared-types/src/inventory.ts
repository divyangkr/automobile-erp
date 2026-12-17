import type { BaseRecord, IsoDate } from './records';

/**
 * Inventory models: the vehicle catalogue (variants) and individual vehicles in stock.
 * Business rules are documented in docs/architecture.md, "Inventory". Amounts are whole rupees.
 */

export type FuelType = 'petrol' | 'diesel' | 'cng' | 'electric' | 'hybrid';
export type Transmission = 'manual' | 'automatic';
export type BodyType = 'hatchback' | 'sedan' | 'suv' | 'mpv';

// ---------------------------------------------------------------- catalogue

/** A model and variant the dealership sells: the catalogue entry vehicles and quotations refer to. */
export interface VehicleVariant extends BaseRecord {
  manufacturer: string;
  model: string;
  variant: string;
  bodyType: BodyType;
  fuelType: FuelType;
  transmission: Transmission;
  /** Colours offered for this variant. */
  colours: string[];
  /** Indicative ex-showroom price (includes GST). Quotations start from it. */
  exShowroomPrice: number;
  /** e.g. "1197 cc, 4-cylinder petrol" or "40.5 kWh battery". */
  engine?: string;
  powerBhp?: number;
  /** e.g. "19.2 km/l" or "452 km range". */
  mileage?: string;
  seatingCapacity: number;
  /** Inactive variants stay on record but cannot be quoted or ordered. */
  active: boolean;
  notes?: string;
}

/** POST /api/inventory/variants */
export interface CreateVariantRequest {
  manufacturer: string;
  model: string;
  variant: string;
  bodyType: BodyType;
  fuelType: FuelType;
  transmission: Transmission;
  colours: string[];
  exShowroomPrice: number;
  engine?: string;
  powerBhp?: number;
  mileage?: string;
  seatingCapacity: number;
  active?: boolean;
  notes?: string;
}

/** PATCH /api/inventory/variants/:id. Model and variant names cannot change once vehicles or sales use them. */
export type UpdateVariantRequest = {
  [K in keyof CreateVariantRequest]?: CreateVariantRequest[K] | null;
};

/** A catalogue entry with its stock position (GET /api/inventory/variants). */
export interface VariantView extends VehicleVariant, VariantStock {}

export interface VariantStock {
  /** Received, inspected and not reserved. */
  available: number;
  reserved: number;
  /** In transit, or received and not yet passed inspection. */
  incoming: number;
  /** Confirmed bookings for this variant still waiting for a vehicle (Sales). */
  waitingBookings: number;
  /** Available at or below the low-stock threshold. */
  lowStock: boolean;
}

// ---------------------------------------------------------------- vehicles

/**
 * in_transit → received → in_stock (after a passed inspection) → allotted → sold.
 * Inventory moves a vehicle up to in_stock; only Sales sets allotted (allocation) and sold (delivery), and a
 * cancelled booking returns its vehicle to in_stock.
 */
export type VehicleStatus = 'in_transit' | 'received' | 'in_stock' | 'allotted' | 'sold';

export type InspectionResult = 'passed' | 'failed';

/** Pre-delivery stock inspection on arrival (damage, documents, accessories). */
export interface VehicleInspection {
  result: InspectionResult;
  inspectedOn: IsoDate;
  inspectedById?: string;
  notes?: string;
}

export interface Vehicle extends BaseRecord {
  /** The catalogue entry. Model, variant and fuel type below are copied from it by the API. */
  variantId: string;
  /** 17-character vehicle identification (chassis) number, upper case. */
  vin: string;
  engineNumber: string;
  model: string;
  variant: string;
  colour: string;
  fuelType: FuelType;
  /** Manufacturer's dispatch or invoice reference. */
  manufacturerRef?: string;
  /** Dealer cost from the manufacturer's invoice (for Finance). */
  purchasePrice?: number;
  status: VehicleStatus;
  /** Expected arrival, for vehicles in transit. */
  expectedOn?: IsoDate;
  /** Arrival date in the dealership yard. */
  receivedOn?: IsoDate;
  inspection?: VehicleInspection;
  notes?: string;
}

/** Where a vehicle stands, for people: worked out from status and inspection. */
export type StockState = 'incoming' | 'awaiting_inspection' | 'inspection_failed' | 'available' | 'reserved' | 'delivered';

/** A vehicle as listed by GET /api/inventory/vehicles. */
export interface VehicleView extends Vehicle {
  stockState: StockState;
  /** Days since arrival, for vehicles in the yard (not delivered). */
  ageDays?: number;
  /** The booking holding the vehicle (reserved) or that bought it (delivered). */
  booking?: VehicleBookingRef;
  /** The purchase order it was dispatched against, if it came through procurement. */
  purchaseOrder?: { id: string; reference: string };
}

export interface VehicleBookingRef {
  id: string;
  reference: string;
  customerName: string;
  status: string;
}

/** GET /api/inventory/vehicles/:id */
export interface VehicleDetail extends VehicleView {
  variantDetails?: VehicleVariant;
  /** Name of the employee who inspected it. */
  inspectedByName?: string;
}

/** POST /api/inventory/vehicles: an incoming vehicle, or one that has already arrived (with receivedOn). */
export interface CreateVehicleRequest {
  variantId: string;
  vin: string;
  engineNumber: string;
  colour: string;
  manufacturerRef?: string;
  purchasePrice?: number;
  expectedOn?: IsoDate;
  receivedOn?: IsoDate;
  notes?: string;
}

/** PATCH /api/inventory/vehicles/:id: record details only. Status changes through the actions below and Sales. */
export interface UpdateVehicleRequest {
  vin?: string;
  engineNumber?: string;
  colour?: string;
  manufacturerRef?: string | null;
  purchasePrice?: number | null;
  expectedOn?: IsoDate | null;
  notes?: string | null;
}

/** POST /api/inventory/vehicles/:id/receive */
export interface ReceiveVehicleRequest {
  receivedOn: IsoDate;
  notes?: string;
}

/** POST /api/inventory/vehicles/:id/inspect. A failed inspection needs notes; the vehicle can be inspected again. */
export interface InspectVehicleRequest {
  result: InspectionResult;
  inspectedOn: IsoDate;
  notes?: string;
}

// ---------------------------------------------------------------- monitoring

export interface AgeingBucket {
  label: string;
  /** Inclusive lower bound in days; the last bucket has no upper bound. */
  fromDays: number;
  toDays?: number;
  count: number;
}

/** GET /api/inventory/summary */
export interface InventorySummary {
  today: IsoDate;
  /** Every vehicle not yet delivered: incoming, received, available and reserved. */
  total: number;
  available: number;
  reserved: number;
  /** In transit from the manufacturer. */
  inTransit: number;
  awaitingInspection: number;
  inspectionFailed: number;
  /** Delivered this calendar month (India time). */
  deliveredThisMonth: number;
  /** Dealer cost of vehicles in the yard (received, available, reserved) with a purchase price. */
  stockValue: number;
  /** Ages of vehicles in the yard and not delivered. */
  ageing: AgeingBucket[];
  /** Vehicles in the yard for more than AGEING_ALERT_DAYS. */
  agedVehicles: number;
  ageingAlertDays: number;
  lowStockThreshold: number;
  /** Active variants at or below the low-stock threshold. */
  lowStock: VariantView[];
}

// ---------------------------------------------------------------- procurement (purchase orders to the manufacturer)

/**
 * Stored status: draft (a planned requirement, still editable) → placed (sent to the manufacturer), or cancelled.
 * How far a placed order has got (allocated, dispatched, received) is worked out from its units.
 */
export type PurchaseOrderStatus = 'draft' | 'placed' | 'cancelled';

/** Shown to people: the stored status, or for a placed order how far its vehicles have got. */
export type PurchaseOrderProgress = 'draft' | 'placed' | 'partly_received' | 'received' | 'cancelled';

/** One variant and colour ordered, in a quantity. */
export interface PurchaseOrderLine {
  /** Line number within the order, from 1. */
  id: number;
  variantId: string;
  /** Copied from the catalogue by the API. */
  model: string;
  variant: string;
  colour: string;
  quantity: number;
  /** Dealer cost per vehicle, if known. Becomes each vehicle's purchase price. */
  unitCost?: number;
}

/**
 * One vehicle the manufacturer has allocated against a line. VIN and engine number may follow later; both are needed
 * to dispatch it, which creates the Inventory vehicle record (in transit).
 */
export interface PurchaseOrderUnit {
  /** Unit number within the order, from 1. */
  id: number;
  lineId: number;
  allocatedOn: IsoDate;
  vin?: string;
  engineNumber?: string;
  dispatchedOn?: IsoDate;
  /** Manufacturer's dispatch or invoice reference. */
  dispatchRef?: string;
  /** The Inventory vehicle created at dispatch. */
  vehicleId?: string;
}

export interface PurchaseOrder extends BaseRecord {
  /** Unique, e.g. "PO/26-27/0001". */
  reference: string;
  manufacturer: string;
  status: PurchaseOrderStatus;
  /** Set when the order is placed (drafts are planned requirements). */
  orderDate?: IsoDate;
  expectedDeliveryDate?: IsoDate;
  lines: PurchaseOrderLine[];
  units: PurchaseOrderUnit[];
  notes?: string;
  cancelledOn?: IsoDate;
  cancellationReason?: string;
}

/** Ordered, allocated, dispatched, in-transit and received counts (for a line or a whole order). */
export interface ProcurementCounts {
  ordered: number;
  allocated: number;
  dispatched: number;
  /** Dispatched and not yet arrived. */
  inTransit: number;
  /** Arrived at the dealership (whatever the inspection). */
  received: number;
  /** Ordered and not yet allocated by the manufacturer. */
  unallocated: number;
}

/** Where one allocated vehicle stands. */
export type UnitState = 'allocated' | 'in_transit' | 'awaiting_inspection' | 'inspection_failed' | 'in_stock' | 'reserved' | 'delivered';

export interface PurchaseOrderUnitView extends PurchaseOrderUnit {
  state: UnitState;
  model: string;
  variant: string;
  colour: string;
  /** Expected arrival of a dispatched vehicle (from the vehicle record). */
  expectedOn?: IsoDate;
  receivedOn?: IsoDate;
}

/** GET /api/inventory/purchase-orders */
export interface PurchaseOrderView extends PurchaseOrder, ProcurementCounts {
  progress: PurchaseOrderProgress;
  /** Sum of quantity × unit cost over lines with a cost. */
  orderValue: number;
}

/** GET /api/inventory/purchase-orders/:id */
export interface PurchaseOrderDetail extends PurchaseOrderView {
  lineCounts: (PurchaseOrderLine & ProcurementCounts)[];
  unitViews: PurchaseOrderUnitView[];
}

export interface PurchaseOrderLineInput {
  variantId: string;
  colour: string;
  quantity: number;
  unitCost?: number;
}

/** POST /api/inventory/purchase-orders: saved as a draft. */
export interface CreatePurchaseOrderRequest {
  manufacturer?: string;
  expectedDeliveryDate?: IsoDate;
  lines: PurchaseOrderLineInput[];
  notes?: string;
}

/** PATCH /api/inventory/purchase-orders/:id: drafts only (a placed order changes through its actions). */
export type UpdatePurchaseOrderRequest = {
  [K in keyof CreatePurchaseOrderRequest]?: CreatePurchaseOrderRequest[K] | null;
};

/** POST /api/inventory/purchase-orders/:id/place */
export interface PlacePurchaseOrderRequest {
  orderDate: IsoDate;
  expectedDeliveryDate?: IsoDate;
}

/** POST /api/inventory/purchase-orders/:id/cancel: only while nothing has been dispatched. */
export interface CancelPurchaseOrderRequest {
  reason: string;
}

/** POST /api/inventory/purchase-orders/:id/units: the manufacturer allocates vehicles against a line. */
export interface AllocateUnitsRequest {
  lineId: number;
  allocatedOn: IsoDate;
  /** How many to allocate without VINs. Ignored when `vins` is given. Default 1. */
  quantity?: number;
  /** One vehicle per VIN, when known. */
  vins?: string[];
}

/** PATCH /api/inventory/purchase-orders/:id/units/:unitId: VIN and engine number before dispatch. */
export interface UpdateUnitRequest {
  vin?: string | null;
  engineNumber?: string | null;
}

/** POST /api/inventory/purchase-orders/:id/units/:unitId/dispatch: creates the vehicle, in transit. */
export interface DispatchUnitRequest {
  vin: string;
  engineNumber: string;
  dispatchedOn: IsoDate;
  expectedOn?: IsoDate;
  dispatchRef?: string;
}

/** Purchase planning, per active variant (GET /api/inventory/purchase-planning). */
export interface PurchasePlanRow {
  variantId: string;
  model: string;
  variant: string;
  available: number;
  /** In transit or awaiting inspection. */
  incoming: number;
  /** On draft or placed orders and not yet dispatched. */
  onOrder: number;
  waitingBookings: number;
  /** Available stock the dealership aims to keep of each variant. */
  targetStock: number;
  /** waiting bookings + target stock − (available + incoming + on order), at least 0. */
  suggested: number;
}
