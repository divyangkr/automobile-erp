import type {
  AppliedGstRate,
  Booking,
  Invoice,
  InvoiceLine,
  InvoicePaymentStatus,
  IsoDate,
  Payment,
} from '@erp/shared-types';
import { adjustmentsTotal, financialYear, saleValueOf } from '../sales/sales.calculations';
import { taxSplit } from './gst';

/**
 * Finance rules as pure functions, unit-tested in test/finance.spec.ts. See docs/architecture.md, "Finance".
 */

/** Bookings that can be invoiced: a vehicle is allocated, or the sale is complete. Never cancelled or confirmed. */
export function isInvoiceable(booking: Pick<Booking, 'status' | 'vehicleId'>): boolean {
  return (booking.status === 'allocated' || booking.status === 'completed') && Boolean(booking.vehicleId);
}

/** The invoice amounts from the booking's agreed price (total plus adjustments) and the GST rate. */
export function invoiceAmounts(
  booking: Booking,
  rate: AppliedGstRate,
): Pick<Invoice, 'saleValue' | 'taxableAmount' | 'gstRate' | 'gstAmount' | 'cessRate' | 'cessAmount' | 'otherCharges' | 'totalAmount'> {
  const saleValue = saleValueOf(booking);
  const split = taxSplit(saleValue, rate);
  const totalAmount = booking.totalAmount + adjustmentsTotal(booking);
  return {
    saleValue,
    taxableAmount: split.taxable,
    gstRate: rate.gstRate,
    gstAmount: split.gst,
    cessRate: rate.cessRate,
    cessAmount: split.cess,
    otherCharges: totalAmount - saleValue,
    totalAmount,
  };
}

/** Price lines from the booking, as printed on the invoice. */
export function invoiceLines(booking: Booking): InvoiceLine[] {
  const lines: InvoiceLine[] = [
    { label: 'Ex-showroom price', amount: booking.exShowroomPrice },
    { label: 'Accessories', amount: booking.accessoriesCharges },
    { label: 'Extended warranty', amount: booking.extendedWarrantyCharges },
    { label: 'Discount', amount: -booking.discount },
    ...(booking.adjustments ?? []).map((a) => ({ label: `Adjustment: ${a.reason}`, amount: a.amount })),
    { label: 'Registration (RTO)', amount: booking.registrationCharges },
    { label: 'Insurance', amount: booking.insuranceCharges },
    { label: 'Other charges', amount: booking.otherCharges },
  ];
  return lines.filter((line, index) => index === 0 || line.amount !== 0);
}

/** Received so far: every payment against the booking, including the booking amount paid before the invoice. */
export function invoiceReceived(invoice: Pick<Invoice, 'bookingId'>, payments: Payment[]): number {
  return payments.filter((p) => p.bookingId === invoice.bookingId).reduce((sum, p) => sum + p.amount, 0);
}

export function paymentStatusOf(total: number, received: number): InvoicePaymentStatus {
  if (received <= 0) return 'unpaid';
  return received >= total ? 'paid' : 'partially_paid';
}

/** Next invoice number for the date's financial year: "INV/26-27/0016". Cancelled invoices keep their numbers. */
export function nextInvoiceNumber(invoiceDate: IsoDate, existing: string[]): string {
  const prefix = `INV/${financialYear(invoiceDate)}/`;
  const highest = existing
    .filter((n) => n.startsWith(prefix))
    .map((n) => Number(n.slice(prefix.length)))
    .reduce((max, n) => (Number.isFinite(n) && n > max ? n : max), 0);
  return `${prefix}${String(highest + 1).padStart(4, '0')}`;
}

/** A due payment (payable): an expense not paid yet, or with no date recorded. */
export function isExpenseDue(expense: { paid?: boolean; expenseDate?: string }): boolean {
  return expense.paid === false || !expense.expenseDate;
}

/** Outstanding amounts by age in days since the invoice date: 0–15, 16–30, over 30. */
export function receivablesAgeing(open: { invoiceDate: string; outstanding: number }[], today: string) {
  const ageing = { upTo15Days: 0, from16To30Days: 0, over30Days: 0 };
  const day = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000;
  for (const item of open) {
    const age = day(today) - day(item.invoiceDate);
    if (age <= 15) ageing.upTo15Days += item.outstanding;
    else if (age <= 30) ageing.from16To30Days += item.outstanding;
    else ageing.over30Days += item.outstanding;
  }
  return ageing;
}
