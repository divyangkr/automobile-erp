import type { ExpenseCategory, InvoicePaymentStatus, InvoiceStatus } from '@erp/shared-types';
import type { BadgeTone } from '@/components/ui/Badge';

/** Display labels and badge colours for Finance values. */

export const PAYMENT_STATUS: Record<InvoicePaymentStatus, { label: string; tone: BadgeTone }> = {
  unpaid: { label: 'Unpaid', tone: 'warning' },
  partially_paid: { label: 'Partially paid', tone: 'info' },
  paid: { label: 'Paid', tone: 'success' },
};

export const INVOICE_STATUS: Record<InvoiceStatus, { label: string; tone: BadgeTone }> = {
  active: { label: 'Active', tone: 'info' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
};

export const EXPENSE_CATEGORY: Record<ExpenseCategory, string> = {
  rent: 'Rent',
  salaries: 'Salaries',
  utilities: 'Utilities',
  marketing: 'Marketing',
  maintenance: 'Maintenance',
  transport: 'Transport',
  office: 'Office',
  other: 'Other',
};

/** "40% GST" or "28% GST + 22% cess". */
export function rateLabel(rate: { gstRate: number; cessRate: number }): string {
  return `${rate.gstRate}% GST${rate.cessRate ? ` + ${rate.cessRate}% cess` : ''}`;
}
