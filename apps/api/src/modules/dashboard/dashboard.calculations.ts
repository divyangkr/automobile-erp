import type {
  ActivitySeries,
  ActivitySummary,
  Booking,
  BookingStatus,
  BookingsSummary,
  Customer,
  DateRange,
  Employee,
  GstRate,
  Invoice,
  IsoDate,
  FollowUp,
  Lead,
  LeadsSummary,
  ModelStock,
  Payment,
  PendingTask,
  Permission,
  SalesSummary,
  StockSummary,
  TasksSummary,
  TestDrive,
  Vehicle,
} from '@erp/shared-types';
import { addDays, inRange } from '../../common/dates';
import { ACTIVE_LEAD_STATUSES } from '../crm/crm.rules';
import { LOW_STOCK_THRESHOLD } from '../inventory/inventory.calculations';
import { BOOKING_STEP_DAYS, bookingAccount, bookingRate, gstIncluded, leadOfBooking, revenueOf, saleValueOf } from '../sales/sales.calculations';
import { invoiceReceived, isInvoiceable } from '../finance/finance.calculations';

/**
 * Dashboard business rules. Pure functions over records loaded by DashboardService,
 * so each rule can be tested with fixed data and a fixed "today".
 * The rules are documented for users in docs/architecture.md, "Dashboard".
 */

export const RECENT_LIMIT = 8;
export const HIGH_DEMAND_THRESHOLD = 3;


/** Open enquiries (new, contacted, interested), shared with the CRM module. */
export { ACTIVE_LEAD_STATUSES };

/** Owned by Inventory, re-exported for the dashboard tests. */
export { LOW_STOCK_THRESHOLD };

/** Bookings still waiting for a vehicle to be allocated. */
const AWAITING_VEHICLE: readonly BookingStatus[] = ['confirmed'];

/** Days allowed for each step before a task is overdue. */
export const TASK_DUE_DAYS = {
  /** An active lead with no follow-up planned should get one by the day after the enquiry. */
  firstContact: 1,
  ...BOOKING_STEP_DAYS,
} as const;

type Lookup<T> = Map<string, T>;

function byId<T extends { id: string }>(rows: T[]): Lookup<T> {
  return new Map(rows.map((row) => [row.id, row]));
}

function newestFirst<T>(rows: T[], date: (row: T) => string, id: (row: T) => string): T[] {
  return [...rows].sort((a, b) => date(b).localeCompare(date(a)) || id(b).localeCompare(id(a)));
}

/** A sale is complete once the vehicle is delivered (booking completed). Cancelled bookings never count. */
export function isCompletedSale(booking: Booking): booking is Booking & { completedOn: IsoDate } {
  return booking.status === 'completed' && Boolean(booking.completedOn);
}

export function isActiveLead(lead: Lead): boolean {
  return ACTIVE_LEAD_STATUSES.includes(lead.status);
}

// ---------------------------------------------------------------- sales

export interface SalesInput {
  bookings: Booking[];
  customers: Customer[];
  employees: Employee[];
  /** The GST rate table (Finance). */
  gstRates: GstRate[];
  invoices: Invoice[];
  payments: Payment[];
}

/**
 * Completed sales in the range, by delivery date. Revenue and GST use the Sales pricing rules and the per-model GST
 * table. Collections are payments received in the range; receivables are outstanding on active invoices today.
 */
export function salesSummary(data: SalesInput, range: DateRange): SalesSummary {
  const sales = data.bookings.filter((b) => isCompletedSale(b) && inRange(b.completedOn, range)) as (Booking & { completedOn: IsoDate })[];
  const customers = byId(data.customers);
  const employees = byId(data.employees);

  const invoiced = data.invoices.filter((i) => i.status === 'active' && inRange(i.invoiceDate, range));

  const recentSales = newestFirst(sales, (b) => b.completedOn, (b) => b.id)
    .slice(0, RECENT_LIMIT)
    .map((booking) => ({
      bookingId: booking.id,
      reference: booking.reference,
      deliveredOn: booking.completedOn,
      customerName: customers.get(booking.customerId)?.fullName ?? booking.customerId,
      model: booking.model,
      variant: booking.variant,
      salesExecutiveName: booking.salesExecutiveId ? employees.get(booking.salesExecutiveId)?.fullName : undefined,
      amount: revenueOf(booking, bookingRate(booking, data.gstRates)),
    }));

  return {
    range,
    revenue: sales.reduce((sum, b) => sum + revenueOf(b, bookingRate(b, data.gstRates)), 0),
    gstAmount: sales.reduce((sum, b) => sum + gstIncluded(saleValueOf(b), bookingRate(b, data.gstRates)), 0),
    collected: data.payments.filter((p) => inRange(p.receivedOn, range)).reduce((sum, p) => sum + p.amount, 0),
    receivables: data.invoices
      .filter((i) => i.status === 'active')
      .reduce((sum, i) => sum + Math.max(i.totalAmount - invoiceReceived(i, data.payments), 0), 0),
    invoiced: {
      total: invoiced.reduce((sum, i) => sum + i.totalAmount, 0),
      received: invoiced.reduce((sum, i) => sum + Math.min(invoiceReceived(i, data.payments), i.totalAmount), 0),
    },
    salesCount: sales.length,
    recentSales,
  };
}

// ---------------------------------------------------------------- bookings

export interface BookingsInput {
  bookings: Booking[];
  customers: Customer[];
  employees: Employee[];
}

export function bookingsSummary(data: BookingsInput, range: DateRange): BookingsSummary {
  const inPeriod = data.bookings.filter((booking) => inRange(booking.bookingDate, range));
  const customers = byId(data.customers);
  const employees = byId(data.employees);

  return {
    range,
    bookingsCount: inPeriod.filter((booking) => booking.status !== 'cancelled').length,
    recentBookings: newestFirst(inPeriod, (b) => b.bookingDate, (b) => b.id)
      .slice(0, RECENT_LIMIT)
      .map((booking) => ({
        bookingId: booking.id,
        reference: booking.reference,
        bookingDate: booking.bookingDate,
        customerName: customers.get(booking.customerId)?.fullName ?? booking.customerId,
        model: booking.model,
        variant: booking.variant,
        colour: booking.colour,
        bookingAmount: booking.bookingAmount,
        status: booking.status,
        salesExecutiveName: booking.salesExecutiveId ? employees.get(booking.salesExecutiveId)?.fullName : undefined,
      })),
  };
}

// ---------------------------------------------------------------- leads

export function leadsSummary(leads: Lead[], followUps: FollowUp[], range: DateRange, today: IsoDate): LeadsSummary {
  const pending = followUps.filter((f) => f.status === 'pending');
  return {
    range,
    activeLeads: leads.filter(isActiveLead).length,
    newLeads: leads.filter((lead) => inRange(lead.enquiryDate, range)).length,
    pendingFollowUps: pending.length,
    overdueFollowUps: pending.filter((f) => f.dueOn < today).length,
  };
}

// ---------------------------------------------------------------- stock

/**
 * Matches a lead's free-text model of interest ("Compact SUV ZX AT") to a stocked model
 * ("Compact SUV"): the longest model name the text starts with, ignoring case.
 */
export function matchModel(modelOfInterest: string | undefined, models: string[]): string | undefined {
  if (!modelOfInterest) return undefined;
  const text = modelOfInterest.trim().toLowerCase();
  return [...models]
    .sort((a, b) => b.length - a.length)
    .find((model) => text === model.toLowerCase() || text.startsWith(`${model.toLowerCase()} `));
}

export interface StockInput {
  vehicles: Vehicle[];
  bookings: Booking[];
  leads: Lead[];
}

export function stockSummary(data: StockInput): StockSummary {
  const names = [...new Set([...data.vehicles.map((v) => v.model), ...data.bookings.map((b) => b.model)])].sort((a, b) =>
    a.localeCompare(b),
  );
  const rows = new Map<string, ModelStock>(
    names.map((model) => [
      model,
      { model, inStock: 0, inTransit: 0, activeLeads: 0, openBookings: 0, demand: 0, lowStock: false, highDemand: false },
    ]),
  );

  for (const vehicle of data.vehicles) {
    const row = rows.get(vehicle.model);
    if (!row) continue;
    if (vehicle.status === 'in_stock') row.inStock += 1;
    if (vehicle.status === 'in_transit') row.inTransit += 1;
  }
  for (const booking of data.bookings) {
    if (AWAITING_VEHICLE.includes(booking.status) && !booking.vehicleId) rows.get(booking.model)!.openBookings += 1;
  }
  for (const lead of data.leads.filter(isActiveLead)) {
    const model = matchModel(lead.modelOfInterest, names);
    if (model) rows.get(model)!.activeLeads += 1;
  }
  for (const row of rows.values()) {
    row.demand = row.activeLeads + row.openBookings;
    row.lowStock = row.inStock <= LOW_STOCK_THRESHOLD;
    row.highDemand = row.demand >= HIGH_DEMAND_THRESHOLD;
  }

  const count = (status: Vehicle['status']) => data.vehicles.filter((v) => v.status === status).length;
  return {
    inStock: count('in_stock'),
    inTransit: count('in_transit'),
    awaitingInspection: count('received'),
    allotted: count('allotted'),
    thresholds: { lowStock: LOW_STOCK_THRESHOLD, highDemand: HIGH_DEMAND_THRESHOLD },
    models: [...rows.values()],
  };
}

// ---------------------------------------------------------------- tasks

export interface TasksInput {
  leads: Lead[];
  followUps: FollowUp[];
  testDrives: TestDrive[];
  vehicles: Vehicle[];
  bookings: Booking[];
  invoices: Invoice[];
  payments: Payment[];
  customers: Customer[];
}

/** The permission a role needs to act on each kind of task, so each role sees its own work. */
export const TASK_PERMISSIONS: Record<PendingTask['type'], Permission> = {
  lead_follow_up: 'leads:write',
  test_drive: 'leads:write',
  allot_vehicle: 'vehicles:write',
  issue_invoice: 'invoices:write',
  collect_payment: 'payments:write',
  deliver_vehicle: 'bookings:write',
};

function urgency(dueOn: IsoDate, today: IsoDate): PendingTask['urgency'] {
  if (dueOn < today) return 'overdue';
  return dueOn === today ? 'due_today' : 'upcoming';
}

function formatInr(amount: number): string {
  return `₹${new Intl.NumberFormat('en-IN').format(amount)}`;
}

/**
 * Open work derived from the records. Completed activities never appear: only pending follow-ups,
 * scheduled test drives and active leads give CRM tasks; only active bookings give sales tasks.
 */
export function pendingTasks(data: TasksInput, today: IsoDate, permissions: readonly Permission[]): TasksSummary {
  const customers = byId(data.customers);
  const name = (customerId: string) => customers.get(customerId)?.fullName ?? customerId;
  const tasks: Omit<PendingTask, 'urgency'>[] = [];

  // CRM: pending follow-ups, active leads with nothing planned, and scheduled test drives.
  const leads = byId(data.leads);
  const vehicles = byId(data.vehicles);
  const contact = (record: { leadId?: string; customerId?: string }) =>
    (record.customerId && customers.get(record.customerId)?.fullName) ||
    (record.leadId && leads.get(record.leadId)?.fullName) ||
    record.customerId ||
    record.leadId ||
    'Unknown';

  const leadsWithPlan = new Set<string>();
  for (const followUp of data.followUps.filter((f) => f.status === 'pending')) {
    if (followUp.leadId) leadsWithPlan.add(followUp.leadId);
    const lead = followUp.leadId ? leads.get(followUp.leadId) : undefined;
    tasks.push({
      id: `lead_follow_up:${followUp.id}`,
      type: 'lead_follow_up',
      title: followUp.kind === 'todo' ? `${followUp.purpose}: ${contact(followUp)}` : `Follow up with ${contact(followUp)}`,
      detail: [followUp.kind === 'todo' ? undefined : followUp.purpose, lead?.modelOfInterest, `by ${followUp.channel}`].filter(Boolean).join(' · '),
      module: 'crm',
      dueOn: followUp.dueOn,
      recordId: followUp.id,
    });
  }
  for (const lead of data.leads.filter((l) => isActiveLead(l) && !leadsWithPlan.has(l.id))) {
    tasks.push({
      id: `lead_follow_up:${lead.id}`,
      type: 'lead_follow_up',
      title: `Plan a follow-up with ${lead.fullName}`,
      detail: `${lead.modelOfInterest ?? 'No vehicle noted'} · ${lead.status} lead, nothing scheduled`,
      module: 'crm',
      dueOn: addDays(lead.enquiryDate, TASK_DUE_DAYS.firstContact),
      recordId: lead.id,
    });
  }
  for (const testDrive of data.testDrives.filter((t) => t.status === 'scheduled')) {
    const vehicle = vehicles.get(testDrive.vehicleId);
    tasks.push({
      id: `test_drive:${testDrive.id}`,
      type: 'test_drive',
      title: `Test drive with ${contact(testDrive)}`,
      detail: `${testDrive.scheduledTime} · ${vehicle ? `${vehicle.model} ${vehicle.variant}` : testDrive.vehicleId}`,
      module: 'crm',
      dueOn: testDrive.scheduledOn,
      recordId: testDrive.id,
    });
  }

  const invoicedBookings = new Set(data.invoices.filter((i) => i.status === 'active').map((i) => i.bookingId));

  // Sales: each active booking gives the next step(s) for the roles that do them.
  for (const booking of data.bookings) {
    const label = `${booking.reference} · ${booking.model} ${booking.variant}, ${booking.colour}`;
    const leadId = leadOfBooking(data.leads, booking)?.id;
    if (AWAITING_VEHICLE.includes(booking.status) && !booking.vehicleId) {
      tasks.push({
        id: `allot_vehicle:${booking.id}`,
        type: 'allot_vehicle',
        title: `Allocate a vehicle to ${name(booking.customerId)}`,
        detail: label,
        module: 'sales',
        dueOn: addDays(booking.bookingDate, TASK_DUE_DAYS.allotVehicle),
        recordId: booking.id,
        leadId,
      });
      continue;
    }
    // Finance: an allocated or delivered booking without an active invoice.
    if (isInvoiceable(booking) && !invoicedBookings.has(booking.id)) {
      tasks.push({
        id: `issue_invoice:${booking.id}`,
        type: 'issue_invoice',
        title: `Issue the invoice for ${name(booking.customerId)}`,
        detail: label,
        module: 'finance',
        dueOn: addDays(booking.bookingDate, TASK_DUE_DAYS.issueInvoice),
        recordId: booking.id,
        leadId,
      });
    }
    if (booking.status !== 'allocated') continue;

    const { outstanding } = bookingAccount(booking, data.payments);
    if (outstanding > 0) {
      tasks.push({
        id: `collect_payment:${booking.id}`,
        type: 'collect_payment',
        title: `Collect payment from ${name(booking.customerId)}`,
        detail: `${booking.reference} · ${formatInr(outstanding)} outstanding`,
        module: 'sales',
        dueOn: booking.expectedDeliveryDate,
        recordId: booking.id,
        leadId,
      });
    } else {
      const vehicle = booking.vehicleId ? vehicles.get(booking.vehicleId) : undefined;
      tasks.push({
        id: `deliver_vehicle:${booking.id}`,
        type: 'deliver_vehicle',
        title: `Hand over the vehicle to ${name(booking.customerId)}`,
        detail: `${label} · fully paid${vehicle && !vehicle.receivedOn ? ' · vehicle still in transit' : ''}`,
        module: 'sales',
        dueOn: booking.delivery?.scheduledOn ?? booking.expectedDeliveryDate,
        recordId: booking.id,
        leadId,
      });
    }
  }

  const visible = tasks
    .filter((task) => permissions.includes(TASK_PERMISSIONS[task.type]))
    .map((task) => ({ ...task, urgency: urgency(task.dueOn, today) }))
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.title.localeCompare(b.title));

  return {
    today,
    total: visible.length,
    overdue: visible.filter((task) => task.urgency === 'overdue').length,
    tasks: visible,
  };
}

// ---------------------------------------------------------------- daily activity

export interface ActivityInput {
  leads?: Lead[];
  bookings?: Booking[];
  payments?: Payment[];
}

/**
 * What happened each day of the range: new enquiries, bookings made (not cancelled), completed sales and money
 * received. Only the series whose records were loaded (the role may read them) are included.
 */
export function dailyActivity(data: ActivityInput, range: DateRange): ActivitySummary {
  const series: ActivitySeries[] = [];
  if (data.leads) series.push('enquiries');
  if (data.bookings) series.push('bookings', 'deliveries');
  if (data.payments) series.push('collected');

  const days: ActivitySummary['days'] = [];
  const index = new Map<IsoDate, ActivitySummary['days'][number]>();
  for (let date = range.from; date <= range.to; date = addDays(date, 1)) {
    const day: ActivitySummary['days'][number] = { date };
    for (const key of series) day[key] = 0;
    days.push(day);
    index.set(date, day);
  }
  const add = (date: IsoDate | undefined, key: ActivitySeries, amount = 1) => {
    const day = date ? index.get(date) : undefined;
    if (day) day[key] = (day[key] ?? 0) + amount;
  };
  for (const lead of data.leads ?? []) add(lead.enquiryDate, 'enquiries');
  for (const booking of data.bookings ?? []) {
    if (booking.status !== 'cancelled') add(booking.bookingDate, 'bookings');
    if (isCompletedSale(booking)) add(booking.completedOn, 'deliveries');
  }
  for (const payment of data.payments ?? []) add(payment.receivedOn, 'collected', payment.amount);
  return { range, series, days };
}
