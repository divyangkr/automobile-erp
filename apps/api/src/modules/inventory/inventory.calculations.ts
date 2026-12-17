import type {
  AgeingBucket,
  Booking,
  IsoDate,
  StockState,
  VariantStock,
  Vehicle,
  VehicleVariant,
} from '@erp/shared-types';
import { daysBetween } from '../../common/dates';

/**
 * Inventory rules as pure functions, unit-tested in test/inventory.spec.ts. See docs/architecture.md, "Inventory".
 */

/** A variant with this many available vehicles or fewer is low on stock (Inventory and the Dashboard). */
export const LOW_STOCK_THRESHOLD = 1;

/** Vehicles in the yard longer than this are flagged as ageing stock. */
export const AGEING_ALERT_DAYS = 60;

export const AGEING_BUCKETS: readonly Omit<AgeingBucket, 'count'>[] = [
  { label: '0–30 days', fromDays: 0, toDays: 30 },
  { label: '31–60 days', fromDays: 31, toDays: 60 },
  { label: '61–90 days', fromDays: 61, toDays: 90 },
  { label: 'Over 90 days', fromDays: 91 },
];

/** Where a vehicle stands, from its status and inspection. */
export function stockStateOf(vehicle: Pick<Vehicle, 'status' | 'inspection'>): StockState {
  switch (vehicle.status) {
    case 'in_transit':
      return 'incoming';
    case 'received':
      return vehicle.inspection?.result === 'failed' ? 'inspection_failed' : 'awaiting_inspection';
    case 'in_stock':
      return 'available';
    case 'allotted':
      return 'reserved';
    case 'sold':
      return 'delivered';
  }
}

/** Received and passed inspection, not reserved or sold: the only vehicles Sales may allocate. */
export function isAvailable(vehicle: Pick<Vehicle, 'status'>): boolean {
  return vehicle.status === 'in_stock';
}

/** In transit, or arrived and not yet through inspection. */
export function isIncoming(vehicle: Pick<Vehicle, 'status'>): boolean {
  return vehicle.status === 'in_transit' || vehicle.status === 'received';
}

/** Physically at the dealership and not delivered. */
export function isInYard(vehicle: Pick<Vehicle, 'status' | 'receivedOn'>): boolean {
  return Boolean(vehicle.receivedOn) && vehicle.status !== 'sold' && vehicle.status !== 'in_transit';
}

/** Days since arrival, for vehicles in the yard. */
export function ageInDays(vehicle: Pick<Vehicle, 'status' | 'receivedOn'>, today: IsoDate): number | undefined {
  return isInYard(vehicle) && vehicle.receivedOn ? Math.max(daysBetween(vehicle.receivedOn, today), 0) : undefined;
}

export function ageingBuckets(vehicles: Vehicle[], today: IsoDate): AgeingBucket[] {
  const ages = vehicles.map((v) => ageInDays(v, today)).filter((age): age is number => age !== undefined);
  return AGEING_BUCKETS.map((bucket) => ({
    ...bucket,
    count: ages.filter((age) => age >= bucket.fromDays && (bucket.toDays === undefined || age <= bucket.toDays)).length,
  }));
}

/** Stock position of one catalogue variant. Waiting bookings are confirmed Sales bookings with no vehicle yet. */
export function variantStock(variant: VehicleVariant, vehicles: Vehicle[], bookings: Booking[]): VariantStock {
  const own = vehicles.filter((v) => v.variantId === variant.id);
  const available = own.filter(isAvailable).length;
  return {
    available,
    reserved: own.filter((v) => v.status === 'allotted').length,
    incoming: own.filter(isIncoming).length,
    waitingBookings: bookings.filter(
      (b) => b.status === 'confirmed' && !b.vehicleId && b.model === variant.model && b.variant === variant.variant,
    ).length,
    lowStock: variant.active && available <= LOW_STOCK_THRESHOLD,
  };
}

/** Case-insensitive model + variant key, used to keep catalogue names unique. */
export function variantKey(v: { model: string; variant: string }): string {
  return `${v.model.trim().toLowerCase()}|${v.variant.trim().toLowerCase()}`;
}
