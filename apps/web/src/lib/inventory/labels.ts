import type { BodyType, FuelType, PurchaseOrderProgress, StockState, Transmission, UnitState } from '@erp/shared-types';
import type { BadgeTone } from '@/components/ui/Badge';

/** Display labels and badge colours for Inventory values. */

export const STOCK_STATE: Record<StockState, { label: string; tone: BadgeTone; hint: string }> = {
  incoming: { label: 'In transit', tone: 'info', hint: 'Not yet arrived' },
  awaiting_inspection: { label: 'Awaiting inspection', tone: 'warning', hint: 'Arrived, not inspected' },
  inspection_failed: { label: 'Inspection failed', tone: 'danger', hint: 'Inspect again once fixed' },
  available: { label: 'Available', tone: 'success', hint: 'Inspected, can be allocated' },
  reserved: { label: 'Reserved', tone: 'info', hint: 'Allocated to a booking' },
  delivered: { label: 'Delivered', tone: 'neutral', hint: 'Handed over; not stock' },
};

export const FUEL_TYPE: Record<FuelType, string> = {
  petrol: 'Petrol',
  diesel: 'Diesel',
  cng: 'CNG',
  electric: 'Electric',
  hybrid: 'Hybrid',
};

export const TRANSMISSION: Record<Transmission, string> = { manual: 'Manual', automatic: 'Automatic' };

export const BODY_TYPE: Record<BodyType, string> = { hatchback: 'Hatchback', sedan: 'Sedan', suv: 'SUV', mpv: 'MPV' };

export function stringOptions<K extends string>(labels: Record<K, string>): { value: K; label: string }[] {
  return (Object.keys(labels) as K[]).map((value) => ({ value, label: labels[value] }));
}

/** Purchase orders: draft (planned), placed, partly or fully received, cancelled. */
export const ORDER_PROGRESS: Record<PurchaseOrderProgress, { label: string; tone: BadgeTone }> = {
  draft: { label: 'Draft', tone: 'neutral' },
  placed: { label: 'Placed', tone: 'info' },
  partly_received: { label: 'Partly received', tone: 'warning' },
  received: { label: 'Received', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
};

/** One vehicle on an order: allocated by the manufacturer, then wherever its Inventory record is. */
export const UNIT_STATE: Record<UnitState, { label: string; tone: BadgeTone }> = {
  allocated: { label: 'Allocated', tone: 'neutral' },
  in_transit: { label: 'In transit', tone: 'info' },
  awaiting_inspection: { label: 'Awaiting inspection', tone: 'warning' },
  inspection_failed: { label: 'Inspection failed', tone: 'danger' },
  in_stock: { label: 'Available', tone: 'success' },
  reserved: { label: 'Reserved', tone: 'info' },
  delivered: { label: 'Delivered', tone: 'neutral' },
};
