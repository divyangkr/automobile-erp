import { Injectable } from '@nestjs/common';
import type { AuthUser, ExpenseCategory, FinanceForecast, FinanceSummary, FinanceTask } from '@erp/shared-types';
import { todayInIndia } from '../../common/dates';
import { CustomersRepository } from '../crm/customers.repository';
import { parseDateRange } from '../dashboard/dashboard.schema';
import { PurchaseOrdersRepository } from '../inventory/purchase-orders.repository';
import { VehiclesRepository } from '../inventory/vehicles.repository';
import { BookingsRepository } from '../sales/bookings.repository';
import { PaymentsRepository } from '../sales/payments.repository';
import { ExpensesRepository } from './expenses.repository';
import { invoiceReceived, isExpenseDue, isInvoiceable, receivablesAgeing } from './finance.calculations';
import { financeForecast } from './forecast.calculations';
import { InvoicesRepository } from './invoices.repository';
import { financeTasks } from './tasks.calculations';

/** GET /api/finance/summary: invoiced, collected and paid expenses in a date range; receivables and payables as of today. GET /api/finance/forecast: next month's cash. GET /api/finance/tasks: what Accounts has to do today. */
@Injectable()
export class FinanceSummaryService {
  constructor(
    private readonly invoices: InvoicesRepository,
    private readonly payments: PaymentsRepository,
    private readonly bookings: BookingsRepository,
    private readonly expenses: ExpensesRepository,
    private readonly orders: PurchaseOrdersRepository,
    private readonly vehicles: VehiclesRepository,
    private readonly customers: CustomersRepository,
  ) {}

  /** Bills are listed only for users who may read expenses. */
  async tasks(user: AuthUser): Promise<FinanceTask[]> {
    const [bookings, invoices, payments, customers, expenses] = await Promise.all([
      this.bookings.findAll(),
      this.invoices.findAll(),
      this.payments.findAll(),
      this.customers.findAll(),
      user.permissions.includes('expenses:read') ? this.expenses.findAll() : [],
    ]);
    return financeTasks({ bookings, invoices, payments, customers, expenses }, todayInIndia());
  }

  async forecast(): Promise<FinanceForecast> {
    const [invoices, payments, bookings, expenses, orders, vehicles] = await Promise.all([
      this.invoices.findAll(),
      this.payments.findAll(),
      this.bookings.findAll(),
      this.expenses.findAll(),
      this.orders.findAll(),
      this.vehicles.findAll(),
    ]);
    return financeForecast({ invoices, payments, bookings, expenses, orders, vehicles }, todayInIndia());
  }

  async summary(query: unknown): Promise<FinanceSummary> {
    const today = todayInIndia();
    const range = parseDateRange(query, today);
    const inRange = (date: string) => date >= range.from && date <= range.to;
    const [invoices, payments, bookings, expenses] = await Promise.all([
      this.invoices.findAll(),
      this.payments.findAll(),
      this.bookings.findAll(),
      this.expenses.findAll(),
    ]);
    const active = invoices.filter((i) => i.status === 'active');
    const sum = <T>(items: T[], value: (item: T) => number) => items.reduce((total, item) => total + value(item), 0);

    const invoiced = active.filter((i) => inRange(i.invoiceDate));
    const collected = payments.filter((p) => inRange(p.receivedOn));
    const balances = active.map((i) => ({ invoiceDate: i.invoiceDate, total: i.totalAmount, received: invoiceReceived(i, payments) }));
    const open = balances.filter((b) => b.received < b.total);
    const invoicedBookings = new Set(active.map((i) => i.bookingId));
    const due = expenses.filter(isExpenseDue);
    const spent = expenses.filter((e) => !isExpenseDue(e) && inRange(e.expenseDate!));
    const byCategory = new Map<ExpenseCategory, number>();
    for (const e of spent) byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + e.amount);

    return {
      range,
      invoiced: {
        count: invoiced.length,
        totalAmount: sum(invoiced, (i) => i.totalAmount),
        received: sum(invoiced, (i) => Math.min(invoiceReceived(i, payments), i.totalAmount)),
        taxableAmount: sum(invoiced, (i) => i.taxableAmount),
        gstAmount: sum(invoiced, (i) => i.gstAmount),
        cessAmount: sum(invoiced, (i) => i.cessAmount),
      },
      collected: { count: collected.length, amount: sum(collected, (p) => p.amount) },
      receivables: {
        invoices: open.length,
        amount: sum(open, (b) => b.total - b.received),
        unpaid: open.filter((b) => b.received <= 0).length,
        partiallyPaid: open.filter((b) => b.received > 0).length,
        ageing: receivablesAgeing(open.map((b) => ({ invoiceDate: b.invoiceDate, outstanding: b.total - b.received })), today),
      },
      payables: { count: due.length, amount: sum(due, (e) => e.amount) },
      toInvoice: bookings.filter((b) => isInvoiceable(b) && !invoicedBookings.has(b.id)).length,
      expenses: {
        count: spent.length,
        amount: sum(spent, (e) => e.amount),
        byCategory: [...byCategory].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount),
      },
    };
  }
}
