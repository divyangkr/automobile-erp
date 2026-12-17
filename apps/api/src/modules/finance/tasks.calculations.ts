import type { Booking, Customer, Expense, FinanceTask, Invoice, IsoDate, Payment, TaskUrgency } from '@erp/shared-types';
import { addDays, indiaDate } from '../../common/dates';
import { adjustmentsTotal, BOOKING_STEP_DAYS } from '../sales/sales.calculations';
import { invoiceReceived, isExpenseDue, isInvoiceable } from './finance.calculations';

/** Bills carry no due date of their own: they are due this many days after the bill date (or the day they were added). */
export const BILL_DUE_DAYS = 7;

export interface FinanceTaskData {
  bookings: Booking[];
  invoices: Invoice[];
  payments: Payment[];
  customers: Customer[];
  /** Empty for a user who may not read expenses. */
  expenses: Expense[];
}

/**
 * What Accounts has to do, longest wait first: bookings to invoice (due as on the Dashboard), invoices with a balance (due
 * by the expected delivery, as a car is handed over only when paid), and unpaid bills.
 */
export function financeTasks(data: FinanceTaskData, today: IsoDate): FinanceTask[] {
  const customers = new Map(data.customers.map((c) => [c.id, c.fullName]));
  const bookings = new Map(data.bookings.map((b) => [b.id, b]));
  const active = data.invoices.filter((i) => i.status === 'active');
  const invoiced = new Set(active.map((i) => i.bookingId));
  const tasks: Omit<FinanceTask, 'id' | 'urgency'>[] = [];

  for (const b of data.bookings) {
    if (!isInvoiceable(b) || invoiced.has(b.id)) continue;
    tasks.push({
      type: 'issue_invoice',
      title: `Invoice ${customers.get(b.customerId) ?? b.customerId}`,
      detail: `${b.reference} · ${b.model} ${b.variant}`,
      amount: b.totalAmount + adjustmentsTotal(b),
      dueOn: addDays(b.bookingDate, BOOKING_STEP_DAYS.issueInvoice),
      recordId: b.id,
    });
  }
  for (const i of active) {
    const outstanding = i.totalAmount - invoiceReceived(i, data.payments);
    if (outstanding <= 0) continue;
    tasks.push({
      type: 'collect_payment',
      title: `Collect from ${customers.get(i.customerId) ?? i.customerId}`,
      detail: i.invoiceNumber,
      amount: outstanding,
      dueOn: bookings.get(i.bookingId)?.expectedDeliveryDate ?? i.invoiceDate,
      recordId: i.id,
    });
  }
  for (const e of data.expenses.filter(isExpenseDue)) {
    tasks.push({
      type: 'pay_bill',
      title: `Pay ${e.paidTo ?? e.description}`,
      detail: e.paidTo ? e.description : e.id,
      amount: e.amount,
      dueOn: addDays(e.expenseDate ?? indiaDate(e.createdAt), BILL_DUE_DAYS),
      recordId: e.id,
    });
  }

  return tasks
    .map((t) => ({ ...t, id: `${t.type}:${t.recordId}`, urgency: urgencyOf(t.dueOn, today) }))
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.title.localeCompare(b.title));
}

function urgencyOf(dueOn: IsoDate, today: IsoDate): TaskUrgency {
  if (dueOn < today) return 'overdue';
  return dueOn === today ? 'due_today' : 'upcoming';
}
