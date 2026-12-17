'use client';

import Link from 'next/link';
import type { Expense, InvoicePaymentStatus, InvoiceStatus } from '@erp/shared-types';
import { Badge } from '@/components/ui/Badge';
import { Code } from '@/components/ui/DataTable';
import { INVOICE_STATUS, PAYMENT_STATUS } from '@/lib/finance/labels';
import records from '@/components/ui/Records.module.css';

export { Balance, rupees } from '@/components/sales/shared';

/** Payment status for an active invoice; "Cancelled" for a cancelled one. */
export function InvoiceStatusBadge({ status, paymentStatus }: { status: InvoiceStatus; paymentStatus: InvoicePaymentStatus }) {
  const label = status === 'cancelled' ? INVOICE_STATUS.cancelled : PAYMENT_STATUS[paymentStatus];
  return (
    <Badge tone={label.tone}>
      {label.label}
    </Badge>
  );
}

/** A due payment (payable): an expense not paid yet, or with no date. Same rule as the API. */
export function isExpenseDue(expense: Pick<Expense, 'paid' | 'expenseDate'>): boolean {
  return expense.paid === false || !expense.expenseDate;
}

export function DuePaymentBadge() {
  return <Badge tone="warning">Payable</Badge>;
}

export function InvoiceLink({ id, number }: { id: string; number: string }) {
  return (
    <Link href={`/finance/invoices/${encodeURIComponent(id)}`} className={records.link}>
      <Code>{number}</Code>
    </Link>
  );
}

export function BookingLink({ id, reference }: { id: string; reference?: string }) {
  return (
    <Link href={`/sales/bookings/${encodeURIComponent(id)}`} className={records.link}>
      <Code>{reference ?? id}</Code>
    </Link>
  );
}

/** "₹12,34,567" from a whole-rupee form value; undefined when it is not a positive whole number. */
export function parseRupees(value: string): number | undefined {
  const cleaned = value.replace(/[,\s₹]/g, '');
  return /^\d+$/.test(cleaned) && Number(cleaned) > 0 ? Number(cleaned) : undefined;
}

export const wholeRupees = (label: string) => (value: string) =>
  !value.trim() || parseRupees(value) !== undefined ? undefined : `${label} must be a whole number of rupees above zero`;
