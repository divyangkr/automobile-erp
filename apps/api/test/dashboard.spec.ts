import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Booking, Customer, FollowUp, Invoice, Lead, Payment, Permission, TestDrive, Vehicle } from '@erp/shared-types';
import {
  bookingsSummary,
  dailyActivity,
  leadsSummary,
  matchModel,
  pendingTasks,
  salesSummary,
  stockSummary,
} from '../src/modules/dashboard/dashboard.calculations';
import { monthTargets, SAMPLE_ACTUALS, targetStatus } from '../src/modules/dashboard/targets.calculations';
import { parseActivityRange, parseDateRange } from '../src/modules/dashboard/dashboard.schema';
import { ValidationException } from '../src/common/validation/validation.exception';

const stamp = { createdAt: '2026-11-01T09:30:00.000Z', updatedAt: '2026-11-01T09:30:00.000Z' };

const customers: Customer[] = [
  { id: 'CUS-1', fullName: 'Asha Rao', phone: '9876500001', ...stamp },
  { id: 'CUS-2', fullName: 'Vijay Nair', phone: '9876500002', ...stamp },
];

function vehicle(id: string, model: string, status: Vehicle['status']): Vehicle {
  return { id, variantId: 'VAR-1', vin: `VIN${id}`, engineNumber: `ENG${id}`, model, variant: 'LX', colour: 'White', fuelType: 'petrol', status, ...stamp };
}

function invoice(id: string, invoiceDate: string, status: Invoice['status'], totalAmount = 1_280_000, bookingId = 'BKG-1'): Invoice {
  return {
    id, invoiceNumber: `INV/26-27/${id}`, bookingId, customerId: 'CUS-2', vehicleId: 'VEH-1', invoiceDate,
    saleValue: totalAmount, taxableAmount: 1_000_000, gstRate: 28, gstAmount: totalAmount - 1_000_000, cessRate: 0, cessAmount: 0,
    otherCharges: 0, totalAmount, status, ...stamp,
  };
}

/** Ex-showroom ₹12.8 L with nothing else: sale value ₹12.8 L, GST ₹2.8 L, revenue ₹10 L. */
function booking(id: string, status: Booking['status'], bookingDate = '2026-12-01', vehicleId?: string, extra: Partial<Booking> = {}): Booking {
  return {
    id, reference: `BK/26-27/${id}`, customerId: 'CUS-2', model: 'Sedan', variant: 'VX', colour: 'Black',
    exShowroomPrice: 1_280_000, registrationCharges: 0, insuranceCharges: 0, accessoriesCharges: 0, extendedWarrantyCharges: 0,
    otherCharges: 0, discount: 0, totalAmount: 1_280_000,
    bookingDate, bookingAmount: 51_000, expectedDeliveryDate: '2026-12-15', status,
    ...(vehicleId ? { vehicleId } : {}), ...stamp, ...extra,
  };
}

function lead(id: string, status: Lead['status'], modelOfInterest = 'Sedan VX', extra: Partial<Lead> = {}): Lead {
  return {
    id, fullName: `Prospect ${id}`, phone: '9876500099', modelOfInterest, source: 'walk_in', status,
    enquiryDate: '2026-11-01', ...stamp, ...extra,
  };
}

const DECEMBER = { from: '2026-12-01', to: '2026-12-31' };

describe('dashboard: sales and revenue', () => {
  const bookings = [
    booking('B1', 'completed', '2026-11-20', 'V1', { completedOn: '2026-12-02' }),
    // Accessories are part of the sale; registration and insurance are collected for others and are not.
    booking('B2', 'completed', '2026-11-25', 'V2', {
      completedOn: '2026-12-05', accessoriesCharges: 128_000, registrationCharges: 140_000, insuranceCharges: 45_000, totalAmount: 1_593_000,
    }),
    booking('B3', 'cancelled', '2026-12-01'),
    booking('B4', 'allocated', '2026-12-01', 'V4'),
    booking('B5', 'completed', '2026-11-01', 'V5', { completedOn: '2026-11-30' }),
  ];
  const data = { bookings, customers, employees: [], gstRates: [], invoices: [], payments: [] };

  it('counts only bookings delivered in the range', () => {
    const summary = salesSummary(data, DECEMBER);
    assert.equal(summary.salesCount, 2);
    assert.equal(summary.revenue, 2_100_000, 'excluding GST: ₹10 L + ₹11 L');
    assert.equal(summary.gstAmount, 588_000);
  });

  it('lists recent sales newest first with references and customer names', () => {
    const { recentSales } = salesSummary(data, DECEMBER);
    assert.deepEqual(recentSales.map((s) => s.bookingId), ['B2', 'B1']);
    assert.equal(recentSales[0].reference, 'BK/26-27/B2');
    assert.equal(recentSales[0].deliveredOn, '2026-12-05');
    assert.equal(recentSales[0].customerName, 'Vijay Nair');
    assert.equal(recentSales[0].amount, 1_100_000);
  });

  it('includes both ends of the range', () => {
    assert.equal(salesSummary(data, { from: '2026-12-02', to: '2026-12-05' }).salesCount, 2);
  });

  it('uses the GST rate table for the model, else the 28% default', () => {
    const gstRates = [{ id: 'GST-1', model: 'Sedan', gstRate: 40, cessRate: 0, ...stamp }];
    const summary = salesSummary({ ...data, gstRates }, DECEMBER);
    // ₹12.8 L and ₹14.08 L at 40%: taxable ₹9,14,286 + ₹10,05,714.
    assert.equal(summary.revenue, 1_920_000);
    assert.equal(summary.gstAmount, 768_000);
    assert.equal(salesSummary({ ...data, gstRates: [{ ...gstRates[0], model: 'MPV' }] }, DECEMBER).revenue, 2_100_000);
  });

  it('adds collections in the range and receivables on active invoices', () => {
    const invoices = [invoice('I1', '2026-12-02', 'active', 1_280_000, 'B4'), invoice('I2', '2026-11-02', 'cancelled', 1_280_000, 'B3')];
    const payments: Payment[] = [
      { id: 'P1', customerId: 'CUS-2', bookingId: 'B4', amount: 51_000, mode: 'upi', receivedOn: '2026-11-30', ...stamp },
      { id: 'P2', customerId: 'CUS-2', bookingId: 'B4', amount: 229_000, mode: 'upi', receivedOn: '2026-12-03', ...stamp },
      { id: 'P3', customerId: 'CUS-2', bookingId: 'B3', amount: 31_000, mode: 'cash', receivedOn: '2026-12-01', ...stamp },
    ];
    const summary = salesSummary({ ...data, invoices, payments }, DECEMBER);
    assert.equal(summary.collected, 260_000, 'payments received in December');
    assert.equal(summary.receivables, 1_000_000, 'the active invoice less everything received on its booking');
  });

  it('never counts active or cancelled bookings as sales', () => {
    const summary = salesSummary({ ...data, bookings: [booking('X1', 'confirmed'), booking('X2', 'allocated'), booking('X3', 'cancelled')] }, DECEMBER);
    assert.equal(summary.salesCount, 0);
    assert.equal(summary.revenue, 0);
  });
});

describe('dashboard: bookings and leads', () => {
  it('counts bookings in the range, excluding cancelled ones, but lists all', () => {
    const bookings = [booking('BKG-1', 'confirmed'), booking('BKG-2', 'cancelled'), booking('BKG-3', 'completed', '2026-11-20')];
    const summary = bookingsSummary({ bookings, customers, employees: [] }, DECEMBER);
    assert.equal(summary.bookingsCount, 1);
    assert.deepEqual(summary.recentBookings.map((b) => b.bookingId), ['BKG-2', 'BKG-1']);
  });

  it('active leads exclude converted and lost leads and ignore the date range', () => {
    const leads = [lead('L1', 'new'), lead('L2', 'contacted'), lead('L3', 'interested'), lead('L4', 'converted'), lead('L5', 'lost')];
    const summary = leadsSummary(leads, [], { from: '2030-01-01', to: '2030-01-31' }, '2030-01-31');
    assert.equal(summary.activeLeads, 3);
    assert.equal(summary.newLeads, 0);
  });

  it('counts new leads by their enquiry date', () => {
    const leads = [lead('L1', 'new', 'Sedan', { enquiryDate: '2026-12-01' }), lead('L2', 'lost', 'Sedan', { enquiryDate: '2026-11-30' })];
    assert.equal(leadsSummary(leads, [], DECEMBER, '2026-12-08').newLeads, 1);
  });

  it('counts pending follow-ups, and those overdue, whatever the range', () => {
    const base = { channel: 'call' as const, createdAt: '', updatedAt: '' };
    const followUps: FollowUp[] = [
      { ...base, id: 'F1', leadId: 'L1', dueOn: '2026-12-07', status: 'pending' },
      { ...base, id: 'F2', leadId: 'L1', dueOn: '2026-12-08', status: 'pending' },
      { ...base, id: 'F3', leadId: 'L1', dueOn: '2026-12-01', status: 'completed' },
      { ...base, id: 'F4', leadId: 'L1', dueOn: '2026-12-01', status: 'cancelled' },
    ];
    const summary = leadsSummary([], followUps, { from: '2030-01-01', to: '2030-01-31' }, '2026-12-08');
    assert.deepEqual([summary.pendingFollowUps, summary.overdueFollowUps], [2, 1]);
  });
});

describe('dashboard: stock and demand', () => {
  it('counts only in-stock vehicles as available', () => {
    const vehicles = [
      vehicle('V1', 'Sedan', 'in_stock'),
      vehicle('V2', 'Sedan', 'in_transit'),
      vehicle('V3', 'Sedan', 'allotted'),
      vehicle('V4', 'Sedan', 'sold'),
      vehicle('V5', 'MPV', 'in_stock'),
      vehicle('V6', 'MPV', 'in_stock'),
    ];
    const summary = stockSummary({ vehicles, bookings: [], leads: [] });
    assert.equal(summary.inStock, 3);
    assert.equal(summary.inTransit, 1);
    assert.equal(summary.allotted, 1);
    const sedan = summary.models.find((m) => m.model === 'Sedan')!;
    assert.equal(sedan.inStock, 1);
    assert.equal(sedan.lowStock, true);
    assert.equal(summary.models.find((m) => m.model === 'MPV')!.lowStock, false);
  });

  it('demand is active leads plus bookings still waiting for a vehicle', () => {
    const vehicles = [vehicle('V1', 'Sedan', 'in_stock'), vehicle('V2', 'Compact SUV', 'in_stock')];
    const bookings = [booking('B1', 'confirmed'), booking('B2', 'confirmed'), booking('B3', 'allocated', '2026-12-01', 'V9'), booking('B4', 'cancelled')];
    const leads = [lead('L1', 'new', 'Sedan VX'), lead('L2', 'converted', 'Sedan VX'), lead('L3', 'contacted', 'Compact SUV ZX'), lead('L4', 'interested', 'x', { modelOfInterest: undefined })];
    const sedan = stockSummary({ vehicles, bookings, leads }).models.find((m) => m.model === 'Sedan')!;
    assert.deepEqual(
      { activeLeads: sedan.activeLeads, openBookings: sedan.openBookings, demand: sedan.demand, highDemand: sedan.highDemand },
      { activeLeads: 1, openBookings: 2, demand: 3, highDemand: true },
    );
  });

  it('matches a model of interest to the longest model name it starts with', () => {
    const models = ['SUV', 'Compact SUV', 'Compact SUV Plus'];
    assert.equal(matchModel('Compact SUV Plus ZX', models), 'Compact SUV Plus');
    assert.equal(matchModel('compact suv', models), 'Compact SUV');
    assert.equal(matchModel('Compact SUVX', models), undefined);
  });
});

describe('dashboard: pending tasks', () => {
  const ALL: Permission[] = ['leads:write', 'vehicles:write', 'invoices:write', 'payments:write', 'bookings:write'];
  const TODAY = '2026-12-08';
  const leads = [
    lead('L1', 'contacted', 'Sedan VX'),
    lead('L2', 'new', 'Sedan VX', { enquiryDate: '2026-12-07' }),
    lead('L3', 'converted', 'Sedan VX', { customerId: 'CUS-1' }),
    lead('L4', 'lost'),
  ];
  const followUp = (id: string, status: FollowUp['status'], dueOn: string, extra: Partial<FollowUp> = {}): FollowUp => ({
    id, dueOn, channel: 'call', status, ...stamp, ...extra,
  });
  const followUps = [
    followUp('F1', 'pending', '2026-12-05', { leadId: 'L1', purpose: 'Price discussion' }),
    followUp('F2', 'completed', '2026-12-01', { leadId: 'L3', completedOn: '2026-12-01', outcome: 'Booked' }),
    followUp('F3', 'cancelled', '2026-12-09', { leadId: 'L4' }),
    followUp('F4', 'pending', '2026-12-09', { customerId: 'CUS-1' }),
  ];
  const testDrive = (id: string, status: TestDrive['status'], scheduledOn: string): TestDrive => ({
    id, leadId: 'L1', vehicleId: 'V1', scheduledOn, scheduledTime: '11:00', salesExecutiveId: 'EMP-1', status, ...stamp,
  });
  const testDrives = [testDrive('T1', 'scheduled', '2026-12-10'), testDrive('T2', 'completed', '2026-12-01'), testDrive('T3', 'cancelled', '2026-12-11')];
  const bookings = [
    booking('B1', 'confirmed', '2026-12-03'),
    booking('B2', 'allocated', '2026-11-20', 'V2'),
    booking('B3', 'allocated', '2026-11-25', 'V3', { expectedDeliveryDate: '2026-12-12' }),
    booking('B4', 'allocated', '2026-11-26', 'V4'),
    booking('B5', 'completed', '2026-11-01', 'V5', { completedOn: '2026-11-15' }),
    booking('B6', 'cancelled', '2026-11-01'),
  ];
  const invoices = [
    invoice('I2', '2026-12-04', 'active', 1_280_000, 'B2'),
    invoice('I3', '2026-12-05', 'active', 1_280_000, 'B3'),
    // A cancelled invoice does not count: B4 still needs one.
    invoice('I4', '2026-12-06', 'cancelled', 1_280_000, 'B4'),
    invoice('I5', '2026-11-10', 'active', 1_280_000, 'B5'),
  ];
  const payments: Payment[] = [
    { id: 'P1', customerId: 'CUS-2', bookingId: 'B2', amount: 51_000, mode: 'upi', receivedOn: '2026-11-20', ...stamp },
    { id: 'P2', customerId: 'CUS-2', bookingId: 'B2', invoiceId: 'I2', amount: 500_000, mode: 'loan', receivedOn: '2026-12-05', ...stamp },
    { id: 'P3', customerId: 'CUS-2', bookingId: 'B3', amount: 1_280_000, mode: 'loan', receivedOn: '2026-12-05', ...stamp },
    { id: 'P4', customerId: 'CUS-2', bookingId: 'B4', amount: 51_000, mode: 'upi', receivedOn: '2026-11-26', ...stamp },
  ];
  const data = { leads, followUps, testDrives, vehicles: [vehicle('V1', 'Sedan', 'in_stock')], bookings, invoices, payments, customers };

  it('derives one task per open activity and none for completed ones', () => {
    const summary = pendingTasks(data, TODAY, ALL);
    assert.deepEqual(summary.tasks.map((t) => t.id).sort(), [
      'allot_vehicle:B1',
      'collect_payment:B2',
      'collect_payment:B4',
      'deliver_vehicle:B3',
      'issue_invoice:B4',
      'lead_follow_up:F1',
      'lead_follow_up:F4',
      'lead_follow_up:L2',
      'test_drive:T1',
    ]);
  });

  it('works out due dates and urgency against today', () => {
    const tasks = Object.fromEntries(pendingTasks(data, TODAY, ALL).tasks.map((t) => [t.id, t]));
    assert.equal(tasks['lead_follow_up:F1'].urgency, 'overdue');
    assert.equal(tasks['lead_follow_up:F1'].title, 'Follow up with Prospect L1');
    assert.equal(tasks['lead_follow_up:F4'].title, 'Follow up with Asha Rao', 'customer follow-ups use the customer name');
    assert.equal(tasks['lead_follow_up:L2'].dueOn, '2026-12-08', 'a lead with nothing planned needs a follow-up the day after the enquiry');
    assert.equal(tasks['lead_follow_up:L2'].urgency, 'due_today');
    assert.equal(tasks['test_drive:T1'].dueOn, '2026-12-10');
    assert.equal(tasks['allot_vehicle:B1'].dueOn, '2026-12-10');
    assert.equal(tasks['allot_vehicle:B1'].urgency, 'upcoming');
    assert.match(tasks['collect_payment:B2'].detail, /₹7,29,000 outstanding/, 'total ₹12.8 L less ₹5.51 L received');
    assert.equal(tasks['collect_payment:B2'].dueOn, '2026-12-15', 'balance is due by the expected delivery date');
    assert.equal(tasks['deliver_vehicle:B3'].dueOn, '2026-12-12');
  });

  it('sorts by due date and counts overdue tasks', () => {
    const summary = pendingTasks(data, TODAY, ALL);
    const dates = summary.tasks.map((t) => t.dueOn);
    assert.deepEqual(dates, [...dates].sort());
    assert.equal(summary.overdue, summary.tasks.filter((t) => t.urgency === 'overdue').length);
    assert.equal(summary.total, 9);
  });

  it('shows each role only the tasks it can act on', () => {
    assert.deepEqual(
      pendingTasks(data, TODAY, ['leads:write']).tasks.map((t) => t.type).sort(),
      ['lead_follow_up', 'lead_follow_up', 'lead_follow_up', 'test_drive'],
    );
    assert.deepEqual(pendingTasks(data, TODAY, ['vehicles:read']).tasks, []);
  });
});

describe('dashboard: date range query', () => {
  it('defaults to month to date', () => {
    assert.deepEqual(parseDateRange({}, '2026-12-08'), { from: '2026-12-01', to: '2026-12-08' });
    assert.deepEqual(parseDateRange({ to: '2026-10-15' }, '2026-12-08'), { from: '2026-10-01', to: '2026-10-15' });
  });

  it('rejects invalid dates, reversed ranges and unknown parameters', () => {
    assert.throws(() => parseDateRange({ from: '2026-02-30' }, '2026-12-08'), ValidationException);
    assert.throws(() => parseDateRange({ from: '2026-12-09', to: '2026-12-01' }, '2026-12-08'), ValidationException);
    assert.throws(() => parseDateRange({ month: '12' }, '2026-12-08'), ValidationException);
  });
});

describe('dashboard: daily activity', () => {
  const range = { from: '2026-12-01', to: '2026-12-03' };
  const payments: Payment[] = [
    { id: 'P1', customerId: 'CUS-2', bookingId: 'B1', amount: 51_000, mode: 'upi', receivedOn: '2026-12-02', ...stamp },
    { id: 'P2', customerId: 'CUS-2', bookingId: 'B1', amount: 9_000, mode: 'cash', receivedOn: '2026-12-02', ...stamp },
    { id: 'P3', customerId: 'CUS-2', bookingId: 'B1', amount: 1_000, mode: 'cash', receivedOn: '2026-11-30', ...stamp },
  ];

  it('has one entry per day with enquiries, bookings (not cancelled), deliveries and money received', () => {
    const summary = dailyActivity(
      {
        leads: [lead('L1', 'new', 'Sedan', { enquiryDate: '2026-12-01' }), lead('L2', 'new', 'Sedan', { enquiryDate: '2026-12-01' })],
        bookings: [
          booking('B1', 'confirmed', '2026-12-02'),
          booking('B2', 'cancelled', '2026-12-02'),
          booking('B3', 'completed', '2026-11-20', 'VEH-1', { completedOn: '2026-12-03' }),
        ],
        payments,
      },
      range,
    );
    assert.deepEqual(summary.series, ['enquiries', 'bookings', 'deliveries', 'collected']);
    assert.deepEqual(summary.days, [
      { date: '2026-12-01', enquiries: 2, bookings: 0, deliveries: 0, collected: 0 },
      { date: '2026-12-02', enquiries: 0, bookings: 1, deliveries: 0, collected: 60_000 },
      { date: '2026-12-03', enquiries: 0, bookings: 0, deliveries: 1, collected: 0 },
    ]);
  });

  it('leaves out the series the role cannot read', () => {
    const summary = dailyActivity({ payments }, range);
    assert.deepEqual(summary.series, ['collected']);
    assert.deepEqual(summary.days[1], { date: '2026-12-02', collected: 60_000 });
  });

  it('accepts at most a year', () => {
    assert.deepEqual(parseActivityRange({ from: '2026-01-01', to: '2026-12-08' }, '2026-12-08'), { from: '2026-01-01', to: '2026-12-08' });
    assert.throws(() => parseActivityRange({ from: '2025-01-01', to: '2026-12-08' }, '2026-12-08'), ValidationException);
  });
});

describe('dashboard: month targets', () => {
  const data = {
    bookings: [
      booking('B1', 'completed', '2026-11-20', 'V1', { completedOn: '2026-12-02' }),
      booking('B2', 'completed', '2026-11-20', 'V2', { completedOn: '2026-11-30' }),
      booking('B3', 'confirmed', '2026-12-03'),
      booking('B4', 'cancelled', '2026-12-04'),
    ],
    testDrives: (['completed', 'scheduled', 'cancelled'] as const).map(
      (status, i): TestDrive => ({ id: `TD-${i}`, leadId: 'L1', vehicleId: 'V1', scheduledOn: '2026-12-04', scheduledTime: '11:00', salesExecutiveId: 'EMP-1', status, ...stamp }),
    ),
    payments: [
      { id: 'P1', customerId: 'CUS-1', bookingId: 'B1', purpose: 'payment', amount: 500_000, mode: 'loan', receivedOn: '2026-12-01', ...stamp },
      { id: 'P2', customerId: 'CUS-1', bookingId: 'B1', purpose: 'payment', amount: 200_000, mode: 'loan', receivedOn: '2026-12-02', ...stamp },
      { id: 'P3', customerId: 'CUS-1', bookingId: 'B3', purpose: 'booking_amount', amount: 25_000, mode: 'loan', receivedOn: '2026-12-03', ...stamp },
    ] as Payment[],
    gstRates: [],
  };
  const all: Permission[] = ['invoices:read', 'bookings:read', 'leads:read'];
  const result = monthTargets(data, '2026-12-08', all);
  const actual = (id: string) => result.targets.find((t) => t.id === id)?.actual;

  it('counts this month from the records; a loan once per booking', () => {
    assert.deepEqual([result.month, result.day, result.days, result.pacePercent], ['2026-12', 8, 31, 26]);
    assert.equal(actual('sales-revenue'), 1_000_000);
    assert.deepEqual([actual('deliveries'), actual('bookings'), actual('test-drives'), actual('loans')], [1, 1, 1, 1]);
  });

  it('marks what the ERP does not record as a sample, and adds it to the total', () => {
    assert.deepEqual(result.targets.filter((t) => t.sample).map((t) => t.id), ['service-revenue', 'financing-revenue', 'service-jobs']);
    assert.equal(result.total?.actual, 1_000_000 + SAMPLE_ACTUALS.serviceRevenue + SAMPLE_ACTUALS.financingRevenue);
    assert.equal(result.revenueToDate?.length, 8);
    assert.equal(result.revenueToDate?.at(-1), result.total?.actual);
    assert.ok(result.revenueToDate![1] - result.revenueToDate![0] >= 1_000_000, 'the sale shows on its delivery day');
  });

  it('within a point of the pace is on track', () => {
    assert.deepEqual([24, 25, 27, 28].map((n) => targetStatus(n, 100, 26)), ['behind', 'on_track', 'on_track', 'ahead']);
  });

  it('holds only targets whose records the role may read', () => {
    const stock = monthTargets(data, '2026-12-08', ['bookings:read']);
    assert.deepEqual(stock.targets.map((t) => t.id), ['deliveries', 'bookings']);
    assert.equal(stock.total, undefined);
    assert.equal(stock.revenueToDate, undefined);
  });
});
