import type { BookingStatus, HandoverStatus, PaymentMode, PaymentPurpose, PriceBreakdown, QuotationStatus } from '@erp/shared-types';
import type { BadgeTone } from '@/components/ui/Badge';
import type { SelectOption } from '@/components/ui/FormField';

/** Display labels and badge colours for Sales values. */

export const QUOTATION_STATUS: Record<QuotationStatus, { label: string; tone: BadgeTone }> = {
  draft: { label: 'Draft', tone: 'neutral' },
  sent: { label: 'Sent', tone: 'info' },
  accepted: { label: 'Accepted', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'neutral' },
  expired: { label: 'Expired', tone: 'neutral' },
};

export const BOOKING_STATUS: Record<BookingStatus, { label: string; tone: BadgeTone }> = {
  confirmed: { label: 'Confirmed', tone: 'info' },
  allocated: { label: 'Vehicle allocated', tone: 'info' },
  completed: { label: 'Completed', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
};

export const HANDOVER_STATUS: Record<HandoverStatus, { label: string; tone: BadgeTone }> = {
  awaiting_vehicle: { label: 'Awaiting vehicle', tone: 'neutral' },
  preparing: { label: 'Preparing', tone: 'info' },
  ready: { label: 'Ready', tone: 'success' },
  scheduled: { label: 'Scheduled', tone: 'success' },
  delivered: { label: 'Delivered', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
};

/** The four modes the spec names come first; card and loan disbursement are kept for Finance's existing records. */
export const PAYMENT_MODE: Record<PaymentMode, string> = {
  cash: 'Cash',
  upi: 'UPI',
  bank_transfer: 'Bank transfer',
  cheque: 'Cheque',
  card: 'Card',
  loan: 'Loan disbursement',
};

/** Modes offered when recording a payment in Sales (as the requirements list them). */
export const SALES_PAYMENT_MODES: PaymentMode[] = ['cash', 'upi', 'bank_transfer', 'cheque'];

export const PAYMENT_PURPOSE: Record<PaymentPurpose, string> = {
  booking_amount: 'Booking advance',
  payment: 'Payment',
};

/** Price lines in display order, with the sign they take in the total. */
export const PRICE_LINES: { key: keyof PriceBreakdown; label: string; deduct?: boolean }[] = [
  { key: 'exShowroomPrice', label: 'Ex-showroom price' },
  { key: 'registrationCharges', label: 'Registration (RTO)' },
  { key: 'insuranceCharges', label: 'Insurance' },
  { key: 'accessoriesCharges', label: 'Accessories' },
  { key: 'extendedWarrantyCharges', label: 'Extended warranty' },
  { key: 'otherCharges', label: 'Other charges' },
  { key: 'discount', label: 'Discount', deduct: true },
];

/** Mirrors the API's total; the API remains the source of truth. */
export function priceTotal(price: PriceBreakdown): number {
  return PRICE_LINES.reduce((sum, line) => sum + (line.deduct ? -1 : 1) * (price[line.key] || 0), 0);
}

export function labelOptions<K extends string>(labels: Record<K, string | { label: string }>, keys?: K[]): SelectOption[] {
  return (keys ?? (Object.keys(labels) as K[])).map((value) => {
    const entry = labels[value];
    return { value, label: typeof entry === 'string' ? entry : entry.label };
  });
}
