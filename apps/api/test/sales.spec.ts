import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Booking, Lead, Payment, PriceBreakdown, Vehicle, VehicleVariant } from '@erp/shared-types';
import {
  bookingAccount,
  bookingJourney,
  catalogue,
  isAllocatable,
  leadsWonByBooking,
  deliveryReadiness,
  effectiveQuotationStatus,
  financialYear,
  gstIncluded,
  missingChecks,
  nextBookingReference,
  revenueOf,
  saleValueOf,
  totalOf,
} from '../src/modules/sales/sales.calculations';

const stamp = { createdAt: '2026-11-01T09:30:00.000Z', updatedAt: '2026-11-01T09:30:00.000Z' };

const PRICE: PriceBreakdown = {
  exShowroomPrice: 1_280_000,
  registrationCharges: 140_000,
  insuranceCharges: 45_000,
  accessoriesCharges: 20_000,
  extendedWarrantyCharges: 12_000,
  otherCharges: 1_500,
  discount: 32_000,
};

function booking(extra: Partial<Booking> = {}): Booking {
  return {
    id: 'B1', reference: 'BK/26-27/0001', customerId: 'C1', model: 'Sedan', variant: 'VX', colour: 'Black', ...PRICE,
    totalAmount: totalOf(PRICE), bookingDate: '2026-12-01', bookingAmount: 51_000, expectedDeliveryDate: '2026-12-20',
    status: 'allocated', vehicleId: 'V1', ...stamp, ...extra,
  };
}

function vehicle(id: string, status: Vehicle['status'], extra: Partial<Vehicle> = {}): Vehicle {
  return {
    id, variantId: 'VAR-1', vin: `VIN${id}`, engineNumber: `ENG${id}`, model: 'Sedan', variant: 'VX', colour: 'Black', fuelType: 'petrol', status,
    receivedOn: '2026-11-20', ...stamp, ...extra,
  };
}

const payment = (amount: number, bookingId = 'B1'): Payment => ({
  id: `P${amount}`, customerId: 'C1', bookingId, amount, mode: 'upi', receivedOn: '2026-12-01', ...stamp,
});

describe('sales: pricing', () => {
  it('on-road total adds every charge and takes off the discount', () => {
    assert.equal(totalOf(PRICE), 1_466_500);
  });

  it('revenue excludes registration, insurance and the GST inside the sale value', () => {
    // Sale value = 12,80,000 + 20,000 + 12,000 − 32,000 = 12,80,000 → GST 2,80,000 at 28%.
    const rate = { gstRate: 28, cessRate: 0 };
    assert.equal(saleValueOf(PRICE), 1_280_000);
    assert.equal(gstIncluded(1_280_000, rate), 280_000);
    assert.equal(revenueOf(PRICE, rate), 1_000_000);
    // At 40% GST the same sale is ₹9,14,286 revenue and ₹3,65,714 GST.
    assert.equal(revenueOf(PRICE, { gstRate: 40, cessRate: 0 }), 914_286);
  });

  it('adjustments change the sale value and the amount payable', () => {
    const b = booking({ adjustments: [{ amount: 25_600, reason: 'Extra accessories', recordedOn: '2026-12-05', recordedBy: 'Admin' }] });
    assert.equal(saleValueOf(b), 1_305_600);
    assert.equal(bookingAccount(b, []).payable, 1_492_100);
  });
});

describe('sales: quotations and bookings', () => {
  it('draft and sent quotations past their validity read as expired; decided ones do not', () => {
    assert.equal(effectiveQuotationStatus({ status: 'sent', validUntil: '2026-12-07' }, '2026-12-08'), 'expired');
    assert.equal(effectiveQuotationStatus({ status: 'draft', validUntil: '2026-12-08' }, '2026-12-08'), 'draft', 'valid on its last day');
    assert.equal(effectiveQuotationStatus({ status: 'accepted', validUntil: '2026-11-01' }, '2026-12-08'), 'accepted');
  });

  it('balance: received counts only this booking; outstanding never goes negative', () => {
    const account = bookingAccount(booking(), [payment(51_000), payment(400_000), payment(99_000, 'B2')]);
    assert.deepEqual(account, { payable: 1_466_500, received: 451_000, outstanding: 1_015_500 });
    assert.equal(bookingAccount(booking({ totalAmount: 100 }), [payment(51_000)]).outstanding, 0);
  });

  it('references run per Indian financial year (April to March)', () => {
    assert.equal(financialYear('2026-04-01'), '26-27');
    assert.equal(financialYear('2027-03-31'), '26-27');
    assert.equal(financialYear('2026-03-31'), '25-26');
    assert.equal(nextBookingReference('2026-12-08', ['BK/26-27/0019', 'BK/26-27/0003', 'BK/25-26/0200']), 'BK/26-27/0020');
    assert.equal(nextBookingReference('2027-04-02', ['BK/26-27/0019']), 'BK/27-28/0001');
  });
});

describe('sales: leads answered by a booking', () => {
  const lead = (id: string, extra: Partial<Lead>): Lead => ({
    id, fullName: 'Customer', source: 'walk_in', status: 'interested', enquiryDate: '2026-12-01', customerId: 'CUS-1', ...stamp, ...extra,
  });

  it('closes open enquiries of the customer for the booked model, and no others', () => {
    const leads = [
      lead('L1', { modelOfInterest: 'Sedan VX' }),
      lead('L2', {}),
      lead('L3', { modelOfInterest: 'Hatchback LX' }),
      lead('L4', { modelOfInterest: 'Sedan', customerId: 'CUS-2' }),
      lead('L5', { modelOfInterest: 'Sedan', status: 'lost' }),
      lead('L6', { modelOfInterest: 'sedan', enquiryDate: '2026-12-09' }),
    ];
    const won = leadsWonByBooking(leads, { customerId: 'CUS-1', model: 'Sedan', bookingDate: '2026-12-08' });
    assert.deepEqual(won.map((l) => l.id), ['L1', 'L2']);
  });
});

describe('sales: delivery readiness', () => {
  const paid = [payment(totalOf(PRICE))];
  const allDone = { pdiDone: true, documentsReady: true, accessoriesFitted: true };

  it('is ready only when the vehicle is in the yard, paid for and prepared', () => {
    const r = deliveryReadiness(booking({ delivery: allDone }), vehicle('V1', 'allotted'), bookingAccount(booking(), paid));
    assert.equal(r.ready, true);
    assert.equal(r.handoverStatus, 'ready');
    const scheduled = deliveryReadiness(booking({ delivery: { ...allDone, scheduledOn: '2026-12-10' } }), vehicle('V1', 'allotted'), bookingAccount(booking(), paid));
    assert.equal(scheduled.handoverStatus, 'scheduled');
  });

  it('lists what is missing: vehicle in transit, balance, inspection, accessories', () => {
    const r = deliveryReadiness(booking(), vehicle('V1', 'allotted', { receivedOn: undefined }), bookingAccount(booking(), [payment(51_000)]));
    assert.equal(r.ready, false);
    assert.equal(r.handoverStatus, 'awaiting_vehicle');
    assert.deepEqual(missingChecks(r), [
      'the vehicle must arrive in the yard',
      'collect the outstanding balance',
      'complete the pre-delivery inspection',
      'get the documents ready',
      'fit the accessories',
    ]);
  });

  it('does not ask for accessories when none were sold', () => {
    const b = booking({ accessoriesCharges: 0 });
    assert.equal(deliveryReadiness(b, vehicle('V1', 'allotted'), bookingAccount(b, [])).accessoriesFitted, true);
  });

  it('completed and cancelled bookings report their own status', () => {
    assert.equal(deliveryReadiness(booking({ status: 'completed' }), vehicle('V1', 'sold'), bookingAccount(booking(), paid)).handoverStatus, 'delivered');
    assert.equal(deliveryReadiness(booking({ status: 'cancelled', vehicleId: undefined }), undefined, bookingAccount(booking(), [])).handoverStatus, 'cancelled');
  });
});

describe('sales: catalogue and availability', () => {
  const variant = (id: string, model: string, name: string, extra: Partial<VehicleVariant> = {}): VehicleVariant => ({
    id, manufacturer: 'Navika Motors', model, variant: name, bodyType: 'sedan', fuelType: 'petrol', transmission: 'manual',
    colours: ['Black', 'White'], exShowroomPrice: 1_280_000, seatingCapacity: 5, active: true, ...stamp, ...extra,
  });
  const variants = [
    variant('VAR-1', 'Sedan', 'VX'),
    variant('VAR-2', 'MPV', 'SX', { exShowroomPrice: 1_180_000 }),
    variant('VAR-3', 'Sedan', 'ZX', { active: false }),
  ];

  it('availability is in stock, awaiting inspection and in transit, minus bookings waiting for a vehicle', () => {
    const vehicles = [
      vehicle('V1', 'in_stock'),
      vehicle('V2', 'in_transit', { receivedOn: undefined, colour: 'White' }),
      vehicle('V3', 'allotted'),
      vehicle('V4', 'sold'),
      vehicle('V5', 'in_stock', { variantId: 'VAR-2', model: 'MPV', variant: 'SX' }),
      vehicle('V6', 'received'),
    ];
    const bookings = [
      booking({ id: 'B1', status: 'confirmed', vehicleId: undefined }),
      booking({ id: 'B2', status: 'allocated', vehicleId: 'V3' }),
      booking({ id: 'B3', status: 'cancelled', vehicleId: undefined }),
    ];
    const items = catalogue(variants, vehicles, bookings);
    const sedan = items.find((c) => c.variantId === 'VAR-1')!;
    assert.deepEqual(
      {
        inStock: sedan.inStock, inTransit: sedan.inTransit, awaiting: sedan.awaitingInspection, waiting: sedan.waitingBookings,
        available: sedan.available, colours: sedan.colours, price: sedan.exShowroomPrice,
      },
      { inStock: 1, inTransit: 1, awaiting: 1, waiting: 1, available: 2, colours: ['Black', 'White'], price: 1_280_000 },
    );
    assert.equal(items.length, 2, 'inactive variants are not on sale');
  });

  it('only available vehicles (received, inspected, not reserved) can be allocated', () => {
    assert.deepEqual(
      (['in_transit', 'received', 'in_stock', 'allotted', 'sold'] as const).filter((status) => isAllocatable({ status })),
      ['in_stock'],
    );
  });
});

describe('sales: road to delivery', () => {
  const today = '2026-12-10';
  const brief = (b: Booking, invoicedOn?: string) => {
    const j = bookingJourney(b, invoicedOn, today);
    return j && [j.stage, j.since, j.daysInStage, j.nextDueOn, j.daysLate];
  };

  it('places each booking at the furthest stage reached, with the days late on its next step', () => {
    const early = { bookingDate: '2026-11-27', allocatedOn: '2026-11-30' };
    assert.deepEqual(brief(booking({ status: 'confirmed', vehicleId: undefined, bookingDate: '2026-11-27' })), ['booked', '2026-11-27', 13, '2026-12-04', 6]);
    assert.deepEqual(brief(booking(early)), ['allocated', '2026-11-30', 10, '2026-12-11', 0]);
    assert.deepEqual(brief(booking({ ...early, expectedDeliveryDate: '2026-12-08' })), ['allocated', '2026-11-30', 10, '2026-12-08', 2], 'an earlier delivery date wins');
    assert.deepEqual(brief(booking(early), '2026-12-05'), ['invoiced', '2026-12-05', 5, '2026-12-20', 0]);
  });

  it('delivered bookings are never late and cancelled ones are off the road', () => {
    assert.deepEqual(brief(booking({ status: 'completed', completedOn: '2026-12-04' })), ['delivered', '2026-12-04', 6, undefined, 0]);
    assert.equal(brief(booking({ status: 'cancelled', vehicleId: undefined })), undefined);
  });
});
