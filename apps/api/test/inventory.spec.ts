import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Booking, Vehicle, VehicleVariant } from '@erp/shared-types';
import {
  ageInDays,
  ageingBuckets,
  isAvailable,
  stockStateOf,
  variantKey,
  variantStock,
} from '../src/modules/inventory/inventory.calculations';

const stamp = { createdAt: '2026-11-01T09:30:00.000Z', updatedAt: '2026-11-01T09:30:00.000Z' };
const TODAY = '2026-12-08';

function vehicle(id: string, status: Vehicle['status'], extra: Partial<Vehicle> = {}): Vehicle {
  return {
    id, variantId: 'VAR-1', vin: `VIN${id}`, engineNumber: `ENG${id}`, model: 'Sedan', variant: 'VX', colour: 'Black',
    fuelType: 'petrol', status, ...(status === 'in_transit' ? {} : { receivedOn: '2026-11-20' }), ...stamp, ...extra,
  };
}

const variant: VehicleVariant = {
  id: 'VAR-1', manufacturer: 'Navika Motors', model: 'Sedan', variant: 'VX', bodyType: 'sedan', fuelType: 'petrol',
  transmission: 'manual', colours: ['Black'], exShowroomPrice: 1_145_000, seatingCapacity: 5, active: true, ...stamp,
};

function booking(id: string, status: Booking['status'], vehicleId?: string): Booking {
  return {
    id, reference: `BK/26-27/${id}`, customerId: 'C1', model: 'Sedan', variant: 'VX', colour: 'Black', exShowroomPrice: 1_145_000,
    registrationCharges: 0, insuranceCharges: 0, accessoriesCharges: 0, extendedWarrantyCharges: 0, otherCharges: 0, discount: 0,
    totalAmount: 1_145_000, bookingDate: '2026-12-01', bookingAmount: 51_000, expectedDeliveryDate: '2026-12-20', status, vehicleId,
    ...stamp,
  };
}

describe('inventory: stock states', () => {
  it('maps status and inspection to what people see', () => {
    assert.equal(stockStateOf(vehicle('V1', 'in_transit')), 'incoming');
    assert.equal(stockStateOf(vehicle('V2', 'received')), 'awaiting_inspection');
    assert.equal(
      stockStateOf(vehicle('V3', 'received', { inspection: { result: 'failed', inspectedOn: '2026-11-21', notes: 'Dent' } })),
      'inspection_failed',
    );
    assert.equal(stockStateOf(vehicle('V4', 'in_stock')), 'available');
    assert.equal(stockStateOf(vehicle('V5', 'allotted')), 'reserved');
    assert.equal(stockStateOf(vehicle('V6', 'sold')), 'delivered');
  });

  it('only received and inspected vehicles are available', () => {
    assert.deepEqual(
      (['in_transit', 'received', 'in_stock', 'allotted', 'sold'] as const).filter((status) => isAvailable({ status })),
      ['in_stock'],
    );
  });
});

describe('inventory: ageing and stock position', () => {
  it('ages count days in the yard; vehicles in transit and delivered have no age', () => {
    assert.equal(ageInDays(vehicle('V1', 'in_stock'), TODAY), 18);
    assert.equal(ageInDays(vehicle('V2', 'in_transit'), TODAY), undefined);
    assert.equal(ageInDays(vehicle('V3', 'sold'), TODAY), undefined);
  });

  it('buckets ages of vehicles in the yard', () => {
    const vehicles = [
      vehicle('V1', 'in_stock', { receivedOn: '2026-12-08' }),
      vehicle('V2', 'allotted', { receivedOn: '2026-11-08' }), // 30 days
      vehicle('V3', 'received', { receivedOn: '2026-10-08' }), // 61 days
      vehicle('V4', 'in_stock', { receivedOn: '2026-08-01' }),
      vehicle('V5', 'sold', { receivedOn: '2026-08-01' }),
      vehicle('V6', 'in_transit'),
    ];
    assert.deepEqual(ageingBuckets(vehicles, TODAY).map((b) => b.count), [2, 0, 1, 1]);
  });

  it('counts a variant’s available, reserved, incoming and waiting bookings', () => {
    const vehicles = [
      vehicle('V1', 'in_stock'),
      vehicle('V2', 'allotted'),
      vehicle('V3', 'in_transit'),
      vehicle('V4', 'received'),
      vehicle('V5', 'sold'),
      vehicle('V6', 'in_stock', { variantId: 'VAR-2' }),
    ];
    const bookings = [booking('B1', 'confirmed'), booking('B2', 'allocated', 'V2'), booking('B3', 'cancelled')];
    assert.deepEqual(variantStock(variant, vehicles, bookings), {
      available: 1, reserved: 1, incoming: 2, waitingBookings: 1, lowStock: true,
    });
    assert.equal(variantStock({ ...variant, active: false }, vehicles, bookings).lowStock, false, 'inactive variants are not flagged');
  });

  it('compares model and variant names without case or spaces at the ends', () => {
    assert.equal(variantKey({ model: ' Sedan', variant: 'vx ' }), variantKey({ model: 'sedan', variant: 'VX' }));
  });
});
