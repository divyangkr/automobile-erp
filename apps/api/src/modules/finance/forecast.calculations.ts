import type {
  Booking,
  Expense,
  ExpenseCategory,
  ExpenditureGroup,
  FinanceForecast,
  Invoice,
  IsoDate,
  Payment,
  PlannedExpense,
  PurchaseOrder,
  Vehicle,
} from '@erp/shared-types';
import { procurementCounts } from '../inventory/procurement.calculations';
import { bookingAccount, isActiveBooking } from '../sales/sales.calculations';
import { invoiceReceived, isExpenseDue } from './finance.calculations';

/**
 * Cash expected in and out next month, from the records. Running costs and booking advances are the average of the last
 * three full months; the rest is what is already owed or ordered. See docs/architecture.md, "Finance".
 */

/** Cash set aside. A fixed sample figure: the ERP holds no bank balance. */
export const WORKING_CAPITAL_RESERVE = 1_15_00_000;
/** GST for a month is paid by this day of the next. */
const GST_DUE_DAY = 20;
const AVERAGE_MONTHS = 3;

const CATEGORY: Record<ExpenseCategory, { label: string; group: ExpenditureGroup }> = {
  salaries: { label: 'Payroll', group: 'salaries' },
  rent: { label: 'Rent', group: 'rent' },
  utilities: { label: 'Utilities', group: 'running' },
  marketing: { label: 'Marketing', group: 'running' },
  maintenance: { label: 'Maintenance', group: 'running' },
  transport: { label: 'Transport', group: 'running' },
  office: { label: 'Office', group: 'running' },
  other: { label: 'Other costs', group: 'running' },
};

/** "2026-12" and 1 → "2027-01". */
export function shiftMonth(month: string, by: number): string {
  return new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + by, 1)).toISOString().slice(0, 7);
}

const sum = <T>(items: T[], value: (item: T) => number) => items.reduce((total, item) => total + value(item), 0);

export interface ForecastInput {
  invoices: Invoice[];
  payments: Payment[];
  bookings: Booking[];
  expenses: Expense[];
  orders: PurchaseOrder[];
  vehicles: Vehicle[];
}

export function financeForecast(data: ForecastInput, today: IsoDate): FinanceForecast {
  const thisMonth = today.slice(0, 7);
  const month = shiftMonth(thisMonth, 1);
  const lastDay = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  const on = (day: number): IsoDate => `${month}-${String(Math.min(day, lastDay)).padStart(2, '0')}`;
  const past = Array.from({ length: AVERAGE_MONTHS }, (_, i) => shiftMonth(thisMonth, -1 - i));
  /** Average of the last full months that have any records. */
  const monthly = <T>(rows: T[], date: (row: T) => string, all: T[] = rows) => {
    const months = past.filter((m) => all.some((row) => date(row).startsWith(m)));
    return { rows: rows.filter((row) => months.some((m) => date(row).startsWith(m))), months: Math.max(months.length, 1) };
  };

  // ---- out
  const planned: Omit<PlannedExpense, 'covered'>[] = [];
  const add = (item: Omit<PlannedExpense, 'covered'>) => item.amount > 0 && planned.push(item);

  const paid = data.expenses.filter((e) => !isExpenseDue(e));
  for (const category of Object.keys(CATEGORY) as ExpenseCategory[]) {
    const { rows, months } = monthly(paid.filter((e) => e.category === category), (e) => e.expenseDate!, paid);
    // Due on the day it was last paid.
    const last = rows.map((e) => e.expenseDate!).sort().at(-1);
    if (last) add({ key: category, ...CATEGORY[category], dueOn: on(Number(last.slice(8))), amount: Math.round(sum(rows, (e) => e.amount) / months) });
  }
  const bills = data.expenses.filter(isExpenseDue);
  add({ key: 'bills', label: `Unpaid bills (${bills.length})`, group: 'running', dueOn: on(1), amount: sum(bills, (e) => e.amount) });

  // Vehicles on order that have not arrived, if expected by the end of the month (or with no date).
  const vehicles = new Map(data.vehicles.map((v) => [v.id, v]));
  for (const order of data.orders) {
    if (order.status === 'cancelled' || (order.expectedDeliveryDate ?? '') > on(31)) continue;
    const toCome = order.lines.map((line) => ({ count: Math.max(line.quantity - procurementCounts(order, vehicles, [line.id]).received, 0), cost: line.unitCost ?? 0 }));
    const due = order.expectedDeliveryDate ?? on(31);
    add({
      key: order.id,
      label: `${order.reference}, ${sum(toCome, (l) => l.count)} to arrive`,
      group: 'vehicles',
      dueOn: due < on(1) ? on(1) : due,
      amount: sum(toCome, (l) => l.count * l.cost),
    });
  }

  const active = data.invoices.filter((i) => i.status === 'active');
  add({
    key: 'gst',
    label: 'GST and cess for the previous month',
    group: 'gst',
    dueOn: on(GST_DUE_DAY),
    amount: sum(active.filter((i) => i.invoiceDate.startsWith(thisMonth)), (i) => i.gstAmount + i.cessAmount),
  });

  let left = WORKING_CAPITAL_RESERVE;
  const expenses = planned
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.label.localeCompare(b.label))
    .map((item) => {
      const covered = Math.min(item.amount, left);
      left -= covered;
      return { ...item, covered };
    });
  const requirement = sum(expenses, (e) => e.amount);
  const gap = requirement - sum(expenses, (e) => e.covered);

  // ---- in
  const invoiced = new Set(active.map((i) => i.bookingId));
  const toDeliver = data.bookings.filter((b) => isActiveBooking(b) && !invoiced.has(b.id) && b.expectedDeliveryDate <= on(31));
  const advances = monthly(data.payments.filter((p) => p.purpose === 'booking_amount'), (p) => p.receivedOn, data.payments);
  const inflows: FinanceForecast['inflows'] = [
    { source: 'deliveries', amount: sum(toDeliver, (b) => bookingAccount(b, data.payments).outstanding) },
    { source: 'receivables', amount: sum(active, (i) => Math.max(i.totalAmount - invoiceReceived(i, data.payments), 0)) },
    { source: 'advances', amount: Math.round(sum(advances.rows, (p) => p.amount) / advances.months) },
  ];
  const inflowTotal = sum(inflows, (i) => i.amount);

  return {
    month,
    reserve: WORKING_CAPITAL_RESERVE,
    requirement,
    gap,
    coveredPercent: requirement > 0 ? Math.floor(((requirement - gap) / requirement) * 100) : 100,
    expenses,
    inflows,
    inflowTotal,
    net: inflowTotal - requirement,
  };
}
