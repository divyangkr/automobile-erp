import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Booking, PurchaseOrder, Vehicle, VehicleVariant } from '@erp/shared-types';
import {
  TARGET_STOCK,
  nextPurchaseOrderReference,
  onOrder,
  orderProgress,
  orderValue,
  procurementCounts,
  purchasePlan,
  unitState,
} from '../src/modules/inventory/procurement.calculations';

const stamp = { createdAt: '2026-11-01T09:30:00.000Z', updatedAt: '2026-11-01T09:30:00.000Z' };

function vehicle(id: string, status: Vehicle['status'], extra: Partial<Vehicle> = {}): Vehicle {
  return {
    id, variantId: 'VAR-1', vin: `VIN${id}`, engineNumber: `ENG${id}`, model: 'Sedan', variant: 'VX', colour: 'Black',
    fuelType: 'petrol', status, ...stamp, ...extra,
  };
}

const variant: VehicleVariant = {
  id: 'VAR-1', manufacturer: 'Navika Motors', model: 'Sedan', variant: 'VX', bodyType: 'sedan', fuelType: 'petrol',
  transmission: 'manual', colours: ['Black'], exShowroomPrice: 1_145_000, seatingCapacity: 5, active: true, ...stamp,
};

function order(status: PurchaseOrder['status'], units: PurchaseOrder['units'] = [], quantity = 4): PurchaseOrder {
  return {
    id: 'PO-1', reference: 'PO/26-27/0001', manufacturer: 'Navika Motors', status, orderDate: '2026-11-20',
    lines: [
      { id: 1, variantId: 'VAR-1', model: 'Sedan', variant: 'VX', colour: 'Black', quantity, unitCost: 1_000_000 },
      { id: 2, variantId: 'VAR-2', model: 'Hatchback', variant: 'LX', colour: 'White', quantity: 1 },
    ],
    units, ...stamp,
  };
}

const booking = (id: string): Booking => ({
  id, reference: id, customerId: 'C1', model: 'Sedan', variant: 'VX', colour: 'Black', exShowroomPrice: 1, registrationCharges: 0,
  insuranceCharges: 0, accessoriesCharges: 0, extendedWarrantyCharges: 0, otherCharges: 0, discount: 0, totalAmount: 1,
  bookingDate: '2026-12-01', bookingAmount: 1, expectedDeliveryDate: '2026-12-20', status: 'confirmed', ...stamp,
});

describe('procurement: references', () => {
  it('numbers orders within the financial year', () => {
    assert.equal(nextPurchaseOrderReference('2026-12-08', []), 'PO/26-27/0001');
    assert.equal(nextPurchaseOrderReference('2026-12-08', ['PO/26-27/0001', 'PO/26-27/0007', 'PO/25-26/0099']), 'PO/26-27/0008');
    assert.equal(nextPurchaseOrderReference('2027-04-01', ['PO/26-27/0007']), 'PO/27-28/0001');
  });
});

describe('procurement: counts and progress', () => {
  const vehicles = new Map([
    ['V1', vehicle('V1', 'in_transit')],
    ['V2', vehicle('V2', 'received', { receivedOn: '2026-12-05' })],
    ['V3', vehicle('V3', 'in_stock', { receivedOn: '2026-12-01' })],
  ]);
  const units = [
    { id: 1, lineId: 1, allocatedOn: '2026-11-25', vehicleId: 'V1' },
    { id: 2, lineId: 1, allocatedOn: '2026-11-25', vehicleId: 'V2' },
    { id: 3, lineId: 1, allocatedOn: '2026-11-25', vehicleId: 'V3' },
    { id: 4, lineId: 2, allocatedOn: '2026-11-26' },
  ];

  it('counts ordered, allocated, dispatched, in transit and received, per line and in all', () => {
    const o = order('placed', units);
    assert.deepEqual(procurementCounts(o, vehicles, [1]), { ordered: 4, allocated: 3, dispatched: 3, inTransit: 1, received: 2, unallocated: 1 });
    assert.deepEqual(procurementCounts(o, vehicles), { ordered: 5, allocated: 4, dispatched: 3, inTransit: 1, received: 2, unallocated: 1 });
  });

  it('works out progress from the vehicles, for placed orders only', () => {
    assert.equal(orderProgress(order('draft'), procurementCounts(order('draft'), vehicles)), 'draft');
    assert.equal(orderProgress(order('placed'), procurementCounts(order('placed'), vehicles)), 'placed');
    const partly = order('placed', units);
    assert.equal(orderProgress(partly, procurementCounts(partly, vehicles)), 'partly_received');
    const done = order('placed', units.slice(1, 3), 2);
    done.lines = done.lines.slice(0, 1);
    assert.equal(orderProgress(done, procurementCounts(done, vehicles)), 'received');
    assert.equal(orderProgress(order('cancelled'), procurementCounts(order('cancelled'), vehicles)), 'cancelled');
  });

  it('tracks each unit through allocation, dispatch, receiving and inspection', () => {
    assert.equal(unitState(undefined), 'allocated');
    assert.equal(unitState(vehicles.get('V1')), 'in_transit');
    assert.equal(unitState(vehicles.get('V2')), 'awaiting_inspection');
    assert.equal(unitState(vehicle('V4', 'received', { inspection: { result: 'failed', inspectedOn: '2026-12-06' } })), 'inspection_failed');
    assert.equal(unitState(vehicles.get('V3')), 'in_stock');
  });

  it('values an order from the lines with a cost', () => {
    assert.equal(orderValue(order('draft').lines), 4_000_000);
  });
});

describe('procurement: planning', () => {
  it('counts vehicles still to come from drafts and placed orders, not cancelled ones', () => {
    const units = [{ id: 1, lineId: 1, allocatedOn: '2026-11-25', vehicleId: 'V1' }, { id: 2, lineId: 1, allocatedOn: '2026-11-25' }];
    assert.equal(onOrder('VAR-1', [order('placed', units)]), 3);
    assert.equal(onOrder('VAR-1', [order('draft')]), 4);
    assert.equal(onOrder('VAR-1', [order('cancelled')]), 0);
  });

  it('suggests waiting bookings plus target stock, less what is available, incoming or on order', () => {
    const stock = [vehicle('V1', 'in_stock', { receivedOn: '2026-12-01' })];
    const [row] = purchasePlan([variant], stock, [booking('B1'), booking('B2')], []);
    assert.equal(row.waitingBookings, 2);
    assert.equal(row.suggested, 2 + TARGET_STOCK - 1);
    const covered = purchasePlan([variant], stock, [booking('B1'), booking('B2')], [order('draft')]);
    assert.equal(covered[0].suggested, 0);
    assert.deepEqual(purchasePlan([{ ...variant, active: false }], [], [], []), []);
  });
});
