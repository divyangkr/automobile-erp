import type {
  Booking,
  IsoDate,
  ProcurementCounts,
  PurchaseOrder,
  PurchaseOrderLine,
  PurchaseOrderProgress,
  PurchasePlanRow,
  UnitState,
  Vehicle,
  VehicleVariant,
} from '@erp/shared-types';
import { financialYear } from '../sales/sales.calculations';
import { stockStateOf, variantStock } from './inventory.calculations';

/**
 * Procurement rules as pure functions, unit-tested in test/procurement.spec.ts. See docs/architecture.md, "Procurement".
 */

/** Available vehicles the dealership aims to keep of each active variant (purchase planning). */
export const TARGET_STOCK = 2;

/** "PO/26-27/0001": numbered within the financial year of the order (or, for a draft, of its creation). */
export function nextPurchaseOrderReference(date: IsoDate, existing: string[]): string {
  const prefix = `PO/${financialYear(date)}/`;
  const highest = existing
    .filter((ref) => ref.startsWith(prefix))
    .map((ref) => Number(ref.slice(prefix.length)))
    .reduce((max, n) => (Number.isFinite(n) && n > max ? n : max), 0);
  return `${prefix}${String(highest + 1).padStart(4, '0')}`;
}

/** Where one allocated unit stands: allocated until dispatched, then wherever its vehicle is. */
export function unitState(vehicle: Pick<Vehicle, 'status' | 'inspection'> | undefined): UnitState {
  if (!vehicle) return 'allocated';
  const state = stockStateOf(vehicle);
  return state === 'incoming' ? 'in_transit' : state === 'available' ? 'in_stock' : state;
}

/** Counts for the given lines (one line, or the whole order). */
export function procurementCounts(order: PurchaseOrder, vehicles: Map<string, Vehicle>, lineIds?: number[]): ProcurementCounts {
  const lines = order.lines.filter((l) => !lineIds || lineIds.includes(l.id));
  const units = order.units.filter((u) => lines.some((l) => l.id === u.lineId));
  const ordered = lines.reduce((sum, l) => sum + l.quantity, 0);
  const dispatched = units.filter((u) => u.vehicleId).length;
  const inTransit = units.filter((u) => u.vehicleId && vehicles.get(u.vehicleId)?.status === 'in_transit').length;
  return {
    ordered,
    allocated: units.length,
    dispatched,
    inTransit,
    received: dispatched - inTransit,
    unallocated: Math.max(ordered - units.length, 0),
  };
}

export function orderProgress(order: PurchaseOrder, counts: ProcurementCounts): PurchaseOrderProgress {
  if (order.status !== 'placed') return order.status;
  if (counts.ordered > 0 && counts.received >= counts.ordered) return 'received';
  return counts.received > 0 ? 'partly_received' : 'placed';
}

export function orderValue(lines: PurchaseOrderLine[]): number {
  return lines.reduce((sum, l) => sum + l.quantity * (l.unitCost ?? 0), 0);
}

/** Vehicles of a variant still to come from drafts and placed orders: ordered and not yet dispatched. */
export function onOrder(variantId: string, orders: PurchaseOrder[]): number {
  return orders
    .filter((o) => o.status === 'draft' || o.status === 'placed')
    .flatMap((o) => o.lines.filter((l) => l.variantId === variantId).map((l) => l.quantity - o.units.filter((u) => u.lineId === l.id && u.vehicleId).length))
    .reduce((sum, n) => sum + Math.max(n, 0), 0);
}

/** Suggested order per active variant: waiting bookings plus target stock, less what is available, incoming or on order. */
export function purchasePlan(variants: VehicleVariant[], vehicles: Vehicle[], bookings: Booking[], orders: PurchaseOrder[]): PurchasePlanRow[] {
  return variants
    .filter((v) => v.active)
    .map((v) => {
      const stock = variantStock(v, vehicles, bookings);
      const ordered = onOrder(v.id, orders);
      const need = stock.waitingBookings + TARGET_STOCK - (stock.available + stock.incoming + ordered);
      return {
        variantId: v.id,
        model: v.model,
        variant: v.variant,
        available: stock.available,
        incoming: stock.incoming,
        onOrder: ordered,
        waitingBookings: stock.waitingBookings,
        targetStock: TARGET_STOCK,
        suggested: Math.max(need, 0),
      };
    })
    .sort((a, b) => b.suggested - a.suggested || a.model.localeCompare(b.model) || a.variant.localeCompare(b.variant));
}
