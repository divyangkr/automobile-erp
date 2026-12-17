import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Booking, Customer, Expense, GstRate, Invoice, Payment, PriceBreakdown, PurchaseOrder, Vehicle } from '@erp/shared-types';
import {
  isExpenseDue,
  receivablesAgeing,
  invoiceAmounts,
  invoiceLines,
  invoiceReceived,
  isInvoiceable,
  nextInvoiceNumber,
  paymentStatusOf,
} from '../src/modules/finance/finance.calculations';
import { financeForecast, shiftMonth, WORKING_CAPITAL_RESERVE } from '../src/modules/finance/forecast.calculations';
import { financeTasks } from '../src/modules/finance/tasks.calculations';
import { DEFAULT_GST_RATE, rateFor, taxSplit } from '../src/modules/finance/gst';
import { totalOf } from '../src/modules/sales/sales.calculations';

const stamp = { createdAt: '2026-11-01T09:30:00.000Z', updatedAt: '2026-11-01T09:30:00.000Z' };

const PRICE: PriceBreakdown = {
  exShowroomPrice: 1_180_000,
  registrationCharges: 120_000,
  insuranceCharges: 45_000,
  accessoriesCharges: 20_000,
  extendedWarrantyCharges: 0,
  otherCharges: 1_500,
  discount: 20_000,
};

function booking(extra: Partial<Booking> = {}): Booking {
  return {
    id: 'B1', reference: 'BK/26-27/0001', customerId: 'C1', model: 'Sedan', variant: 'VX', colour: 'Black', fuelType: 'petrol', ...PRICE,
    totalAmount: totalOf(PRICE), bookingDate: '2026-12-01', bookingAmount: 51_000, expectedDeliveryDate: '2026-12-20',
    status: 'allocated', vehicleId: 'V1', ...stamp, ...extra,
  };
}

const rate = (model: string, gstRate: number, fuelType?: GstRate['fuelType'], cessRate = 0): GstRate => ({
  id: `GST-${model}-${fuelType ?? 'all'}`, model, gstRate, cessRate, ...(fuelType ? { fuelType } : {}), ...stamp,
});

describe('finance: GST rate table', () => {
  const rates = [rate('Sedan', 40), rate('Compact SUV', 40), rate('Compact SUV', 5, 'electric')];

  it('uses the fuel-type row, then the model row, then the default', () => {
    assert.deepEqual(rateFor(rates, 'Compact SUV', 'electric'), { gstRate: 5, cessRate: 0, rateId: 'GST-Compact SUV-electric' });
    assert.equal(rateFor(rates, 'Compact SUV', 'cng').gstRate, 40);
    assert.equal(rateFor(rates, 'sedan').gstRate, 40, 'model names match without case');
    assert.deepEqual(rateFor(rates, 'Roadster'), DEFAULT_GST_RATE);
  });

  it('splits a GST-inclusive amount into whole rupees that add up', () => {
    assert.deepEqual(taxSplit(1_280_000, { gstRate: 28, cessRate: 0 }), { taxable: 1_000_000, gst: 280_000, cess: 0 });
    // ₹6,85,000 at 18%: taxable ₹5,80,508; GST takes the rounding so cess stays at ₹0.
    assert.deepEqual(taxSplit(685_000, { gstRate: 18, cessRate: 0 }), { taxable: 580_508, gst: 104_492, cess: 0 });
    const withCess = taxSplit(1_500_000, { gstRate: 28, cessRate: 22 });
    assert.deepEqual(withCess, { taxable: 1_000_000, gst: 280_000, cess: 220_000 });
  });
});

describe('finance: invoices', () => {
  it('invoices only allocated or delivered bookings with a vehicle', () => {
    assert.equal(isInvoiceable(booking()), true);
    assert.equal(isInvoiceable(booking({ status: 'completed' })), true);
    assert.equal(isInvoiceable(booking({ status: 'confirmed', vehicleId: undefined })), false);
    assert.equal(isInvoiceable(booking({ status: 'cancelled' })), false);
    assert.equal(isInvoiceable(booking({ vehicleId: undefined })), false);
  });

  it('takes the amounts from the booking price, including adjustments', () => {
    // Sale value 11,80,000 + 20,000 − 20,000 = 11,80,000 at 40% → taxable 8,42,857.
    const amounts = invoiceAmounts(booking(), { gstRate: 40, cessRate: 0 });
    assert.deepEqual(
      [amounts.saleValue, amounts.taxableAmount, amounts.gstAmount, amounts.cessAmount, amounts.otherCharges, amounts.totalAmount],
      [1_180_000, 842_857, 337_143, 0, 166_500, 1_346_500],
    );
    const adjusted = invoiceAmounts(booking({ adjustments: [{ amount: 14_000, reason: 'Mats', recordedOn: '2026-12-02', recordedBy: 'Admin' }] }), DEFAULT_GST_RATE);
    assert.deepEqual([adjusted.saleValue, adjusted.totalAmount], [1_194_000, 1_360_500]);
  });

  it('lists the price lines, leaving out zero lines and showing the discount as negative', () => {
    const labels = invoiceLines(booking()).map((l) => [l.label, l.amount]);
    assert.deepEqual(labels, [
      ['Ex-showroom price', 1_180_000],
      ['Accessories', 20_000],
      ['Discount', -20_000],
      ['Registration (RTO)', 120_000],
      ['Insurance', 45_000],
      ['Other charges', 1_500],
    ]);
  });

  it('counts every payment on the booking and derives the payment status', () => {
    const payments: Payment[] = [
      { id: 'P1', customerId: 'C1', bookingId: 'B1', amount: 51_000, mode: 'upi', receivedOn: '2026-12-01', ...stamp },
      { id: 'P2', customerId: 'C1', bookingId: 'B1', invoiceId: 'I1', amount: 49_000, mode: 'cash', receivedOn: '2026-12-03', ...stamp },
      { id: 'P3', customerId: 'C2', bookingId: 'B2', amount: 10_000, mode: 'cash', receivedOn: '2026-12-03', ...stamp },
    ];
    assert.equal(invoiceReceived({ bookingId: 'B1' }, payments), 100_000);
    assert.equal(paymentStatusOf(100_000, 0), 'unpaid');
    assert.equal(paymentStatusOf(100_000, 99_999), 'partially_paid');
    assert.equal(paymentStatusOf(100_000, 100_000), 'paid');
  });

  it('numbers invoices per financial year; cancelled numbers are not reused', () => {
    assert.equal(nextInvoiceNumber('2026-12-08', ['INV/26-27/0014', 'INV/26-27/0006', 'INV/25-26/0099']), 'INV/26-27/0015');
    assert.equal(nextInvoiceNumber('2027-04-01', ['INV/26-27/0014']), 'INV/27-28/0001');
  });
});

describe('finance: receivables ageing and due payments', () => {
  it('puts outstanding amounts in 0–15, 16–30 and over-30-day buckets by invoice date', () => {
    const open = [
      { invoiceDate: '2026-12-08', outstanding: 100 },
      { invoiceDate: '2026-11-23', outstanding: 200 }, // 15 days
      { invoiceDate: '2026-11-22', outstanding: 300 }, // 16 days
      { invoiceDate: '2026-11-08', outstanding: 400 }, // 30 days
      { invoiceDate: '2026-11-07', outstanding: 500 }, // 31 days
    ];
    assert.deepEqual(receivablesAgeing(open, '2026-12-08'), { upTo15Days: 300, from16To30Days: 700, over30Days: 500 });
  });

  it('treats unpaid or undated expenses as due payments', () => {
    assert.equal(isExpenseDue({ paid: true, expenseDate: '2026-12-01' }), false);
    assert.equal(isExpenseDue({ paid: false, expenseDate: '2026-12-01' }), true);
    assert.equal(isExpenseDue({ paid: true }), true);
  });
});

describe('finance: to do', () => {
  const data = {
    customers: [{ id: 'CUS-1', fullName: 'Asha Rao' }, { id: 'CUS-2', fullName: 'Ravi Nair' }] as Customer[],
    bookings: [
      { id: 'BKG-1', reference: 'BK/1', customerId: 'CUS-1', vehicleId: 'VEH-1', status: 'allocated', model: 'Sedan', variant: 'VX', totalAmount: 10_00_000, bookingDate: '2026-12-01', expectedDeliveryDate: '2026-12-20' },
      { id: 'BKG-2', reference: 'BK/2', customerId: 'CUS-2', vehicleId: 'VEH-2', status: 'allocated', model: 'MPV', variant: 'GX', totalAmount: 12_00_000, bookingDate: '2026-11-20', expectedDeliveryDate: '2026-12-08' },
      { id: 'BKG-3', reference: 'BK/3', customerId: 'CUS-2', status: 'confirmed', model: 'MPV', variant: 'GX', totalAmount: 12_00_000, bookingDate: '2026-11-01', expectedDeliveryDate: '2026-12-01' },
    ] as Booking[],
    invoices: [
      { id: 'INV-1', invoiceNumber: 'INV/1', bookingId: 'BKG-1', customerId: 'CUS-1', status: 'cancelled', totalAmount: 10_00_000, invoiceDate: '2026-12-02' },
      { id: 'INV-2', invoiceNumber: 'INV/2', bookingId: 'BKG-2', customerId: 'CUS-2', status: 'active', totalAmount: 12_00_000, invoiceDate: '2026-12-02' },
    ] as Invoice[],
    payments: [{ id: 'PAY-1', bookingId: 'BKG-2', amount: 2_00_000 }] as Payment[],
    expenses: [
      { id: 'EXP-1', description: 'Compressor service', paidTo: 'Air Tools', amount: 18_500, expenseDate: '2026-11-28', paid: false, createdAt: '2026-12-03T05:00:00.000Z' },
      { id: 'EXP-2', description: 'Rent', amount: 4_50_000, expenseDate: '2026-12-05', paid: true, createdAt: '2026-12-05T05:00:00.000Z' },
    ] as Expense[],
  };

  it('lists what to invoice, collect and pay, longest wait first, with the amount left', () => {
    assert.deepEqual(
      financeTasks(data, '2026-12-08').map((t) => [t.id, t.amount, t.dueOn, t.urgency]),
      [
        ['pay_bill:EXP-1', 18_500, '2026-12-05', 'overdue'],
        ['collect_payment:INV-2', 10_00_000, '2026-12-08', 'due_today'],
        ['issue_invoice:BKG-1', 10_00_000, '2026-12-15', 'upcoming'],
      ],
    );
  });

  it('drops a balance once it is paid in full', () => {
    const payments = [{ id: 'PAY-2', bookingId: 'BKG-2', amount: 12_00_000 }] as Payment[];
    assert.ok(!financeTasks({ ...data, payments }, '2026-12-08').some((t) => t.type === 'collect_payment'));
  });
});

describe('finance: forecast for next month', () => {
  const expense = (id: string, category: Expense['category'], amount: number, expenseDate?: string, paid = true): Expense => ({ id, category, description: id, amount, expenseDate, paid, ...stamp });
  const order = (id: string, expectedDeliveryDate: string, extra: Partial<PurchaseOrder> = {}): PurchaseOrder => ({
    id, reference: id, manufacturer: 'M', status: 'placed', expectedDeliveryDate,
    lines: [{ id: 1, variantId: 'VAR-1', model: 'Sedan', variant: 'VX', colour: 'Black', quantity: 2, unitCost: 1_000_000 }], units: [], ...stamp, ...extra,
  });
  const invoice = { id: 'I1', bookingId: 'B1', invoiceDate: '2026-12-03', status: 'active', totalAmount: 1_000_000, gstAmount: 250_000, cessAmount: 10_000 } as Invoice;
  const pay = (bookingId: string, amount: number, receivedOn: string, purpose: Payment['purpose'] = 'payment') => ({ id: `${bookingId}-${amount}`, customerId: 'C1', bookingId, amount, receivedOn, purpose, mode: 'upi', ...stamp }) as Payment;
  const forecast = financeForecast(
    {
      invoices: [invoice],
      payments: [pay('B1', 400_000, '2026-12-03'), pay('B2', 50_000, '2026-11-10', 'booking_amount')],
      bookings: [booking(), booking({ id: 'B2', status: 'confirmed' }), booking({ id: 'B3', status: 'confirmed', expectedDeliveryDate: '2027-02-10' }), booking({ id: 'B4', status: 'cancelled' })],
      expenses: [expense('r1', 'rent', 450_000, '2026-10-05'), expense('r2', 'rent', 450_000, '2026-11-05'), expense('m', 'marketing', 100_000, '2026-10-14'), expense('dec', 'office', 9_000, '2026-12-02'), expense('bill', 'utilities', 64_000, undefined, false)],
      orders: [
        order('PO-1', '2026-12-12', { units: [{ id: 1, lineId: 1, allocatedOn: '2026-12-01', vehicleId: 'V9' }] }),
        order('PO-2', '2027-02-01'),
        order('PO-3', '2027-01-10', { status: 'cancelled' }),
      ],
      vehicles: [{ id: 'V9', status: 'in_stock' } as Vehicle],
    },
    '2026-12-08',
  );
  const amount = (key: string) => forecast.expenses.find((e) => e.key === key)?.amount;

  it('averages running costs over the last full months with records', () => {
    assert.equal(forecast.month, '2027-01');
    assert.equal(amount('rent'), 450_000);
    assert.equal(amount('marketing'), 50_000);
    assert.equal(amount('office'), undefined, 'the current month is not a full one');
    assert.equal(amount('bills'), 64_000);
  });

  it('adds vehicles still to arrive by then, and this month’s GST', () => {
    assert.equal(amount('PO-1'), 1_000_000, 'one of two has arrived');
    assert.deepEqual([amount('PO-2'), amount('PO-3')], [undefined, undefined]);
    assert.equal(amount('gst'), 260_000);
  });

  it('expects balances on invoices and on bookings to deliver, counting each once', () => {
    const payable = booking().totalAmount;
    assert.deepEqual(forecast.inflows, [
      { source: 'deliveries', amount: payable - 50_000 },
      { source: 'receivables', amount: 600_000 },
      { source: 'advances', amount: 50_000 },
    ]);
    assert.equal(forecast.net, forecast.inflowTotal - forecast.requirement);
  });

  it('pays from the reserve in due-date order', () => {
    const dates = forecast.expenses.map((e) => e.dueOn);
    assert.deepEqual(dates, [...dates].sort());
    assert.equal(forecast.gap, Math.max(forecast.requirement - WORKING_CAPITAL_RESERVE, 0));
    assert.equal(shiftMonth('2026-12', 1), '2027-01');
  });
});
