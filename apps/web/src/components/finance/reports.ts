import type { DateRange, InvoiceView, Permission } from '@erp/shared-types';
import { getFinanceSummary, listExpenses, listInvoices, listPayments } from '@/lib/api/finance';
import { config } from '@/lib/config';
import { daysBetween, localToday } from '@/lib/dashboard/date-range';
import { EXPENSE_CATEGORY, PAYMENT_STATUS } from '@/lib/finance/labels';
import { formatDateRange } from '@/lib/format';
import { PAYMENT_MODE, PAYMENT_PURPOSE } from '@/lib/sales/labels';
import type { Report, ReportTable, ReportValue } from '@/lib/export/report';

/*
 * Downloadable Finance reports, built in the browser from the same list endpoints the pages use.
 * Each report becomes one table: one Excel sheet, or one section of the printable page.
 */

export type ReportKey = 'summary' | 'invoices' | 'payments' | 'outstanding' | 'expenses' | 'gst';

export const REPORTS: { key: ReportKey; label: string; hint: string; permission: Permission }[] = [
  { key: 'summary', label: 'Finance summary', hint: 'Invoiced, collected, outstanding, expenses', permission: 'invoices:read' },
  { key: 'invoices', label: 'Invoice register', hint: 'Every invoice with tax and balance', permission: 'invoices:read' },
  { key: 'payments', label: 'Payments received', hint: 'Customer receipts by date', permission: 'payments:read' },
  { key: 'outstanding', label: 'Outstanding invoices', hint: 'Still unpaid today, with age', permission: 'invoices:read' },
  { key: 'expenses', label: 'Expense statement', hint: 'Expenses by date and category', permission: 'expenses:read' },
  { key: 'gst', label: 'GST on invoices', hint: 'Taxable value, GST and cess by rate', permission: 'invoices:read' },
];

export type Timeframe = 'this_month' | 'last_month' | 'this_quarter' | 'this_year' | 'last_year' | 'custom';

export const TIMEFRAMES: { value: Timeframe; label: string }[] = [
  { value: 'this_month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
  { value: 'this_quarter', label: 'This quarter' },
  { value: 'this_year', label: 'This financial year' },
  { value: 'last_year', label: 'Last financial year' },
  { value: 'custom', label: 'Custom dates' },
];

function iso(year: number, month: number, day: number): string {
  const d = new Date(year, month, day);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** The dates for a timeframe; quarters and years follow the Indian financial year (April to March). */
export function timeframeRange(timeframe: Exclude<Timeframe, 'custom'>, now: Date = new Date()): DateRange {
  const year = now.getFullYear();
  const month = now.getMonth();
  const today = localToday(now);
  const fyStart = month >= 3 ? year : year - 1;
  switch (timeframe) {
    case 'this_month':
      return { from: iso(year, month, 1), to: today };
    case 'last_month':
      return { from: iso(year, month - 1, 1), to: iso(year, month, 0) };
    case 'this_quarter': {
      const quarterStart = month >= 3 ? 3 + Math.floor((month - 3) / 3) * 3 : 0;
      return { from: iso(year, quarterStart, 1), to: today };
    }
    case 'this_year':
      return { from: iso(fyStart, 3, 1), to: today };
    case 'last_year':
      return { from: iso(fyStart - 1, 3, 1), to: iso(fyStart, 2, 31) };
  }
}

const sum = <T>(rows: T[], pick: (row: T) => number) => rows.reduce((total, row) => total + pick(row), 0);

function invoiceStatus(i: InvoiceView): string {
  return i.status === 'cancelled' ? 'Cancelled' : PAYMENT_STATUS[i.paymentStatus].label;
}

async function summaryTable(range: DateRange, subtitle: string, canExpenses: boolean): Promise<ReportTable> {
  const s = await getFinanceSummary(range);
  const rows: ReportValue[][] = [
    ['Invoiced (incl. GST)', s.invoiced.count, s.invoiced.totalAmount],
    ['  Taxable value', null, s.invoiced.taxableAmount],
    ['  GST', null, s.invoiced.gstAmount],
    ['  Cess', null, s.invoiced.cessAmount],
    ['  Received on these invoices', null, s.invoiced.received],
    ['Payments collected', s.collected.count, s.collected.amount],
    ['Outstanding today (all invoices)', s.receivables.invoices, s.receivables.amount],
    ['Bookings to invoice today', s.toInvoice, null],
  ];
  if (canExpenses) {
    rows.push(['Expenses', s.expenses.count, s.expenses.amount]);
    [...s.expenses.byCategory].sort((a, b) => b.amount - a.amount).forEach((c) => rows.push([`  ${EXPENSE_CATEGORY[c.category]}`, null, c.amount]));
    rows.push(['Collected less expenses', null, s.collected.amount - s.expenses.amount]);
  }
  return {
    name: 'Summary',
    title: 'Finance summary',
    subtitle,
    columns: [
      { header: 'Item', width: 34 },
      { header: 'Count', type: 'number', width: 10 },
      { header: 'Amount', type: 'money', width: 16 },
    ],
    rows,
  };
}

async function invoicesTable(range: DateRange, subtitle: string): Promise<ReportTable> {
  const rows = (await listInvoices({ from: range.from, to: range.to })).sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate) || a.invoiceNumber.localeCompare(b.invoiceNumber));
  const active = rows.filter((i) => i.status === 'active');
  return {
    name: 'Invoices',
    title: 'Invoice register',
    subtitle: `${subtitle} · totals exclude cancelled invoices`,
    columns: [
      { header: 'Invoice', width: 18, nowrap: true },
      { header: 'Date', type: 'date' },
      { header: 'Customer', width: 22 },
      { header: 'Booking', width: 14, nowrap: true },
      { header: 'Vehicle', width: 28 },
      { header: 'Status', width: 14 },
      { header: 'Taxable value', type: 'money' },
      { header: 'GST', type: 'money' },
      { header: 'Cess', type: 'money' },
      { header: 'Other charges', type: 'money' },
      { header: 'Total', type: 'money' },
      { header: 'Received', type: 'money' },
      { header: 'Outstanding', type: 'money' },
    ],
    rows: rows.map((i) => [
      i.invoiceNumber,
      i.invoiceDate,
      i.customerName,
      i.bookingReference ?? '',
      i.vehicleLabel,
      invoiceStatus(i),
      i.taxableAmount,
      i.gstAmount,
      i.cessAmount,
      i.otherCharges,
      i.totalAmount,
      i.received,
      i.status === 'active' ? i.outstanding : null,
    ]),
    totals: [
      `Total (${active.length} active)`,
      null,
      null,
      null,
      null,
      null,
      sum(active, (i) => i.taxableAmount),
      sum(active, (i) => i.gstAmount),
      sum(active, (i) => i.cessAmount),
      sum(active, (i) => i.otherCharges),
      sum(active, (i) => i.totalAmount),
      sum(active, (i) => i.received),
      sum(active, (i) => i.outstanding),
    ],
    empty: 'No invoices in this period',
  };
}

async function paymentsTable(range: DateRange, subtitle: string): Promise<ReportTable> {
  const rows = (await listPayments({ from: range.from, to: range.to })).sort((a, b) => a.receivedOn.localeCompare(b.receivedOn));
  return {
    name: 'Payments',
    title: 'Payments received',
    subtitle,
    columns: [
      { header: 'Received', type: 'date' },
      { header: 'Customer', width: 22 },
      { header: 'Booking', width: 14, nowrap: true },
      { header: 'Invoice', width: 18, nowrap: true },
      { header: 'For', width: 16 },
      { header: 'Mode', width: 18 },
      { header: 'Reference', width: 20 },
      { header: 'Amount', type: 'money' },
    ],
    rows: rows.map((p) => [
      p.receivedOn,
      p.customerName,
      p.bookingReference ?? '',
      p.invoiceNumber ?? '',
      PAYMENT_PURPOSE[p.purpose ?? 'payment'],
      PAYMENT_MODE[p.mode],
      p.reference ?? '',
      p.amount,
    ]),
    totals: [`Total (${rows.length})`, null, null, null, null, null, null, sum(rows, (p) => p.amount)],
    empty: 'No payments in this period',
  };
}

async function outstandingTable(range: DateRange, subtitle: string, today: string): Promise<ReportTable> {
  const rows = (await listInvoices({ status: 'active', from: range.from, to: range.to }))
    .filter((i) => i.outstanding > 0)
    .sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate));
  return {
    name: 'Outstanding',
    title: 'Outstanding invoices',
    subtitle: `${subtitle} · invoice dates · balances as of today`,
    columns: [
      { header: 'Invoice', width: 18, nowrap: true },
      { header: 'Date', type: 'date' },
      { header: 'Days', type: 'number', width: 8 },
      { header: 'Customer', width: 22 },
      { header: 'Vehicle', width: 28 },
      { header: 'Total', type: 'money' },
      { header: 'Received', type: 'money' },
      { header: 'Outstanding', type: 'money' },
    ],
    rows: rows.map((i) => [i.invoiceNumber, i.invoiceDate, Math.max(daysBetween(i.invoiceDate, today), 0), i.customerName, i.vehicleLabel, i.totalAmount, i.received, i.outstanding]),
    totals: [`Total (${rows.length})`, null, null, null, null, sum(rows, (i) => i.totalAmount), sum(rows, (i) => i.received), sum(rows, (i) => i.outstanding)],
    empty: 'Nothing outstanding',
  };
}

async function expensesTable(range: DateRange, subtitle: string): Promise<ReportTable> {
  // Paid expenses only: due payments are not spending yet.
  const rows = (await listExpenses({ status: 'paid', from: range.from, to: range.to })).sort((a, b) => a.expenseDate!.localeCompare(b.expenseDate!));
  return {
    name: 'Expenses',
    title: 'Expense statement',
    subtitle,
    columns: [
      { header: 'Date', type: 'date' },
      { header: 'Category', width: 14 },
      { header: 'Description', width: 34 },
      { header: 'Paid to', width: 22 },
      { header: 'Mode', width: 16 },
      { header: 'Reference', width: 18 },
      { header: 'Amount', type: 'money' },
    ],
    rows: rows.map((e) => [e.expenseDate!, EXPENSE_CATEGORY[e.category], e.description, e.paidTo ?? '', e.mode ? PAYMENT_MODE[e.mode] : '', e.reference ?? '', e.amount]),
    totals: [`Total (${rows.length})`, null, null, null, null, null, sum(rows, (e) => e.amount)],
    empty: 'No expenses in this period',
  };
}

async function gstTable(range: DateRange, subtitle: string): Promise<ReportTable> {
  const rows = await listInvoices({ status: 'active', from: range.from, to: range.to });
  const groups = new Map<string, { gstRate: number; cessRate: number; rows: InvoiceView[] }>();
  for (const i of rows) {
    const key = `${i.gstRate}/${i.cessRate}`;
    const group = groups.get(key) ?? { gstRate: i.gstRate, cessRate: i.cessRate, rows: [] };
    group.rows.push(i);
    groups.set(key, group);
  }
  const sorted = [...groups.values()].sort((a, b) => a.gstRate - b.gstRate || a.cessRate - b.cessRate);
  const line = (g: { rows: InvoiceView[] }) => [
    g.rows.length,
    sum(g.rows, (i) => i.taxableAmount),
    sum(g.rows, (i) => i.gstAmount),
    sum(g.rows, (i) => i.cessAmount),
    sum(g.rows, (i) => i.gstAmount + i.cessAmount),
    sum(g.rows, (i) => i.saleValue),
  ];
  return {
    name: 'GST',
    title: 'GST on invoices',
    subtitle: `${subtitle} · active invoices`,
    columns: [
      { header: 'GST rate', type: 'rate', width: 10 },
      { header: 'Cess rate', type: 'rate', width: 10 },
      { header: 'Invoices', type: 'number', width: 10 },
      { header: 'Taxable value', type: 'money', width: 16 },
      { header: 'GST', type: 'money' },
      { header: 'Cess', type: 'money' },
      { header: 'Total tax', type: 'money' },
      { header: 'Sale value', type: 'money', width: 16 },
    ],
    rows: sorted.map((g) => [g.gstRate, g.cessRate, ...line(g)]),
    totals: ['Total', null, ...line({ rows })],
    empty: 'No invoices in this period',
  };
}

/** Fetches and builds the chosen reports, in the order they are listed. */
export async function buildReport(keys: ReportKey[], range: DateRange, can: (p: Permission) => boolean): Promise<Report> {
  const period = formatDateRange(range.from, range.to);
  const subtitle = `${config.dealershipName} · ${period}`;
  const today = localToday();
  const chosen = REPORTS.filter((r) => keys.includes(r.key) && can(r.permission));
  const tables = await Promise.all(
    chosen.map((r) => {
      switch (r.key) {
        case 'summary':
          return summaryTable(range, subtitle, can('expenses:read'));
        case 'invoices':
          return invoicesTable(range, subtitle);
        case 'payments':
          return paymentsTable(range, subtitle);
        case 'outstanding':
          return outstandingTable(range, subtitle, today);
        case 'expenses':
          return expensesTable(range, subtitle);
        case 'gst':
          return gstTable(range, subtitle);
      }
    }),
  );
  const title = chosen.length === 1 ? chosen[0].label : 'Finance reports';
  return {
    fileName: `${title.toLowerCase().replace(/\s+/g, '-')}_${range.from}_to_${range.to}`,
    title,
    subtitle,
    tables,
  };
}
