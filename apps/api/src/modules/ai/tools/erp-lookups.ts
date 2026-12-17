import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  BookingView,
  CatalogueItem,
  Customer,
  InvoiceView,
  LeadStatus,
  LeadView,
  Permission,
  RegistrationCandidate,
  RegistrationView,
  VehicleView,
} from '@erp/shared-types';
import { validate } from '../../../common/validation/schema';
import { CustomersService } from '../../crm/customers.service';
import { LeadsService } from '../../crm/leads.service';
import { DashboardService } from '../../dashboard/dashboard.service';
import { parseDateRange } from '../../dashboard/dashboard.schema';
import { AttendanceService } from '../../employees/attendance.service';
import { EmployeesRepository } from '../../employees/employees.repository';
import { FinanceSummaryService } from '../../finance/finance-summary.service';
import { InvoicesService } from '../../finance/invoices.service';
import { VehiclesService } from '../../inventory/vehicles.service';
import { checklistProgress } from '../../registrations/registrations.calculations';
import { RegistrationsService } from '../../registrations/registrations.service';
import { BookingsService } from '../../sales/bookings.service';
import { isActiveBooking } from '../../sales/sales.calculations';
import { SalesOverviewService } from '../../sales/sales-overview.service';
import type { AiToolSpec } from '../providers/ai-provider';
import { findTool } from './tool-catalogue';
import { parametersOf, schemaOf, type ToolField } from './tool-fields';
import type { ToolRunner } from './tool-runner';

/** Records in one answer. The total is always given, so the model can say that there are more. */
export const MAX_ROWS = 10;

type Input = Partial<Record<string, string>>;

interface Lookup {
  /** When to use it, for the model. */
  guidance: string;
  fields: Record<string, ToolField>;
  run(input: Input, permissions: readonly Permission[]): Promise<unknown>;
}

const BOOKING_FILTERS = ['active', 'late', 'no_vehicle', 'balance_due', 'delivered', 'cancelled'] as const;
type BookingFilter = (typeof BOOKING_FILTERS)[number];
const REGISTRATION_FILTERS = ['not_started', 'in_progress', 'missing_documents', 'objection', 'awaiting_rc', 'finished'] as const;
type RegistrationFilter = (typeof REGISTRATION_FILTERS)[number];
/** For the summaries. */
const PERIOD: Record<string, ToolField> = {
  from: { description: 'First day, YYYY-MM-DD; null for the 1st of the month of "to"' },
  to: { description: 'Last day, YYYY-MM-DD; null for today' },
};
const LEAD_STATUSES: readonly LeadStatus[] = ['new', 'contacted', 'interested', 'converted', 'lost'];

/**
 * The read-only lookups agents may call. Each reads through the same services as the ERP's own pages, so figures
 * always agree. To add one: declare it in tool-catalogue.ts, list it on an agent, and add it here.
 * Free-text notes, email and street addresses are left out: results go to the AI provider.
 */
@Injectable()
export class ErpLookups implements ToolRunner {
  private readonly lookups: Record<string, Lookup>;

  constructor(
    private readonly customers: CustomersService,
    private readonly leads: LeadsService,
    private readonly bookings: BookingsService,
    private readonly catalogue: SalesOverviewService,
    private readonly vehicles: VehiclesService,
    private readonly invoices: InvoicesService,
    private readonly finance: FinanceSummaryService,
    private readonly registrations: RegistrationsService,
    private readonly employees: EmployeesRepository,
    private readonly attendance: AttendanceService,
    private readonly dashboard: DashboardService,
  ) {
    this.lookups = {
      find_customer: {
        guidance: 'Finds customers by name, phone number, city or customer ID.',
        fields: { search: { description: 'Name, phone, city or ID, e.g. "Anil Mehta"', required: true } },
        run: async ({ search }) => rows(matching(await this.customers.search(), search, (c) => [c.id, c.fullName, c.phone, c.city]), customerRow),
      },
      find_lead: {
        guidance: 'Finds sales enquiries by name, phone, model of interest or lead ID, newest first. An existing customer can also have a lead.',
        fields: {
          search: { description: 'Name, phone, model or ID; null for all' },
          status: { description: 'Only leads with this status; null for any', values: LEAD_STATUSES },
        },
        run: async ({ search, status }) => {
          const leads = (await this.leads.list()).filter((l) => !status || l.status === status);
          return rows(matching(leads, search, (l) => [l.id, l.fullName, l.phone, l.modelOfInterest, l.customerId]), leadRow);
        },
      },
      find_booking: {
        guidance: "Finds bookings with the car, where it is, delivery date and balance. Use it for questions on a customer's car or delivery. Newest first.",
        fields: {
          search: { description: 'Customer name, phone, booking reference, model, colour or VIN; null for all' },
          filter: {
            description:
              'active: not delivered or cancelled. late: the next step is overdue. no_vehicle: still waiting for a car. balance_due: active with money to collect. null for any',
            values: BOOKING_FILTERS,
          },
        },
        run: async ({ search, filter }) => {
          const bookings = (await this.bookings.list()).filter((b) => inFilter(b, filter as BookingFilter | undefined));
          return rows(
            matching(bookings, search, (b) => [b.id, b.reference, b.customerId, b.customerName, b.customerPhone, b.model, b.variant, b.colour, b.vehicleLabel]),
            bookingRow,
          );
        },
      },
      check_stock: {
        guidance: 'Stock, incoming cars, colours and indicative ex-showroom price for each variant.',
        fields: { search: { description: 'Model, variant, fuel, gearbox or colour, e.g. "Sedan VX"; null for every variant' } },
        run: async ({ search }) => {
          const [catalogue, vehicles] = await Promise.all([this.catalogue.catalogue(), this.vehicles.findAll()]);
          const found = matching(catalogue, search, (c) => [c.model, c.variant, c.fuelType, c.transmission, ...c.colours]);
          return rows(found, (c) => stockRow(c, vehicles));
        },
      },
      find_invoice: {
        guidance: 'Finds invoices with GST, payments received and the balance, newest first.',
        fields: {
          search: { description: 'Customer name, phone, invoice number, booking reference, car or VIN; null for all' },
          payment: { description: 'Only active invoices with this payment status; null for any', values: ['unpaid', 'partially_paid', 'paid'] },
        },
        run: async ({ search, payment }) => {
          const invoices = (await this.invoices.list()).filter((i) => !payment || (i.status === 'active' && i.paymentStatus === payment));
          return rows(matching(invoices, search, (i) => [i.id, i.invoiceNumber, i.customerName, i.customerPhone, i.bookingReference, i.vehicleLabel, i.vin]), invoiceRow);
        },
      },
      outstanding_summary: {
        guidance: 'Total still owed on invoices, and the largest balances. Bookings not yet invoiced are not included.',
        fields: {},
        run: async () => {
          const owed = (await this.invoices.list({ status: 'active' })).filter((i) => i.outstanding > 0).sort((a, b) => b.outstanding - a.outstanding);
          return { totalOutstanding: owed.reduce((sum, i) => sum + i.outstanding, 0), ...rows(owed, invoiceRow) };
        },
      },
      find_registration: {
        guidance: 'Finds RTO registrations with the stage, missing documents, objections, fee, registration number and RC. Newest first.',
        fields: {
          search: { description: 'Customer name, phone, booking reference, registration or application number, model or VIN; null for all' },
          filter: {
            description:
              'not_started: cars allocated or delivered with no registration yet. in_progress: RC not received yet. missing_documents: checklist incomplete, not yet submitted. objection: an RTO objection is open. awaiting_rc: approved, RC not received. finished: RC received. null for any registration',
            values: REGISTRATION_FILTERS,
          },
        },
        run: async ({ search, filter }) => {
          if (filter === 'not_started') {
            const waiting = matching(await this.registrations.candidates(), search, (c) => [c.bookingReference, c.customerName, c.customerPhone, c.model, c.variant, c.vin]);
            return rows(waiting, candidateRow);
          }
          const found = (await this.registrations.list()).filter((r) => inRegistrationFilter(r, filter as RegistrationFilter | undefined));
          return rows(
            matching(found, search, (r) => [
              r.id,
              r.bookingReference,
              r.customerName,
              r.customerPhone,
              r.model,
              r.variant,
              r.vin,
              r.applicationNumber,
              r.registrationNumber,
              // As printed on the plate: "MH 12 VK 4521".
              r.registrationNumber?.replace(/^(.{2})(\d{1,2})([A-Z]*)(\d+)$/, '$1 $2 $3 $4'),
            ]),
            registrationRow,
          );
        },
      },
      dashboard_summary: {
        guidance:
          'Revenue excluding GST, deliveries, money collected, bookings, leads, follow-ups and stock, worked out from the records. "now" figures are current, whatever the period. Revenue here is car sales only: the Dashboard total revenue also adds sample service and financing figures, so it is higher. Targets are not included. To compare periods, call it once for each.',
        fields: PERIOD,
        run: async (input, permissions) => {
          const period = parseDateRange(input, this.dashboard.today());
          const can = (p: Permission) => permissions.includes(p);
          const [sales, bookings, leads, stock] = await Promise.all([
            can('invoices:read') ? this.dashboard.sales(period) : undefined,
            can('bookings:read') ? this.dashboard.bookingsSummary(period) : undefined,
            can('leads:read') ? this.dashboard.leadsSummary(period) : undefined,
            can('vehicles:read') ? this.dashboard.stock() : undefined,
          ]);
          return {
            period,
            ...(sales && {
              sales: { revenueExcludingGst: sales.revenue, carsDelivered: sales.salesCount, collected: sales.collected, invoiced: sales.invoiced.total, outstandingNow: sales.receivables },
            }),
            ...(bookings && { bookingsMade: bookings.bookingsCount }),
            ...(leads && {
              leads: { newLeads: leads.newLeads, openNow: leads.activeLeads, followUpsToDoNow: leads.pendingFollowUps, followUpsOverdueNow: leads.overdueFollowUps },
            }),
            ...(stock && {
              stockNow: {
                inStock: stock.inStock,
                inTransit: stock.inTransit,
                awaitingInspection: stock.awaitingInspection,
                allotted: stock.allotted,
                lowOnStock: stock.models.filter((m) => m.lowStock).map((m) => m.model),
                highDemand: stock.models.filter((m) => m.highDemand).map((m) => m.model),
              },
            }),
          };
        },
      },
      sales_report: {
        guidance: 'Cars booked, cancelled and delivered in a period, by model and by sales executive. Counts of cars, not money.',
        fields: PERIOD,
        run: async (input) => {
          const period = parseDateRange(input, this.dashboard.today());
          const inPeriod = (date?: string) => date !== undefined && date >= period.from && date <= period.to;
          const [bookings, employees] = await Promise.all([this.bookings.list(), this.employees.findAll()]);
          const booked = bookings.filter((b) => b.status !== 'cancelled' && inPeriod(b.bookingDate));
          const delivered = bookings.filter((b) => b.status === 'completed' && inPeriod(b.completedOn));
          const executive = (b: BookingView) => employees.find((e) => e.id === b.salesExecutiveId)?.fullName ?? 'Not assigned';
          const tally = (nameOf: (b: BookingView) => string) =>
            [...new Set([...booked, ...delivered].map(nameOf))]
              .map((name) => ({ name, booked: booked.filter((b) => nameOf(b) === name).length, delivered: delivered.filter((b) => nameOf(b) === name).length }))
              .sort((a, b) => b.delivered - a.delivered || b.booked - a.booked);
          return {
            period,
            booked: booked.length,
            delivered: delivered.length,
            cancelled: bookings.filter((b) => b.status === 'cancelled' && inPeriod(b.cancelledOn)).length,
            byModel: tally((b) => b.model),
            bySalesExecutive: tally(executive),
          };
        },
      },
      finance_report: {
        guidance:
          'Invoiced, GST, collected and expenses by category for a period, as on the Finance page. receivables (owed by customers, with age), payables (expenses to pay) and toInvoice (bookings not yet invoiced) are current, whatever the period.',
        fields: PERIOD,
        run: (input) => this.finance.summary(input),
      },
      team_summary: {
        guidance: "Head count by department, and today's attendance with who is absent or on leave. For sales by person use the sales report.",
        fields: {},
        run: async () => {
          const team = await this.dashboard.team();
          const away = (await this.attendance.list({ date: team.date })).filter((a) => a.status !== 'present');
          return {
            date: team.date,
            activeEmployees: team.activeEmployees,
            byDepartment: team.byDepartment.map((d) => ({ name: d.name, active: d.active })),
            attendanceToday: team.today,
            awayToday: away.map((a) => ({ name: a.employeeName, department: a.departmentName, status: a.status })),
          };
        },
      },
    };
  }

  spec(name: string): AiToolSpec | undefined {
    const lookup = this.lookup(name);
    if (!lookup) return undefined;
    return { name, description: `${findTool(name)!.description}. ${lookup.guidance}`, parameters: parametersOf(lookup.fields) };
  }

  async run(name: string, input: unknown, permissions: readonly Permission[]): Promise<unknown> {
    const lookup = this.lookup(name);
    if (!lookup) throw new NotFoundException(`"${name}" is not available yet`);
    return lookup.run(validate(schemaOf<Input>(lookup.fields), input, 'create'), permissions);
  }

  private lookup(name: string): Lookup | undefined {
    return Object.hasOwn(this.lookups, name) ? this.lookups[name] : undefined;
  }
}

/** Records in which every word of the search appears somewhere, in any order ("mehta sedan" finds Anil Mehta's Sedan). */
export function matching<T>(records: T[], search: string | undefined, textOf: (record: T) => (string | undefined)[]): T[] {
  if (!search) return records;
  // A phone number written with spaces, dashes or +91 is one word.
  const phone = /^[+\d\s()-]+$/.test(search) ? search.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '') : '';
  const words = phone.length >= 3 ? [phone] : search.toLowerCase().split(/[\s,·]+/).filter(Boolean);
  return records.filter((record) => {
    const text = textOf(record).filter(Boolean).join(' ').toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

function rows<T>(found: T[], row: (record: T) => object) {
  return { total: found.length, shown: Math.min(found.length, MAX_ROWS), records: found.slice(0, MAX_ROWS).map(row) };
}

function inFilter(b: BookingView, filter: BookingFilter | undefined): boolean {
  switch (filter) {
    case undefined:
      return true;
    case 'active':
      return isActiveBooking(b);
    case 'late':
      return isActiveBooking(b) && (b.journey?.daysLate ?? 0) > 0;
    case 'no_vehicle':
      return isActiveBooking(b) && !b.vehicleId;
    case 'balance_due':
      return isActiveBooking(b) && b.outstanding > 0;
    case 'delivered':
      return b.status === 'completed';
    case 'cancelled':
      return b.status === 'cancelled';
  }
}

function inRegistrationFilter(r: RegistrationView, filter: RegistrationFilter | undefined): boolean {
  switch (filter) {
    case 'in_progress':
      return r.stage !== 'rc_received';
    case 'missing_documents':
      return r.stage === 'preparing' && r.checklistDone < r.checklistTotal;
    case 'objection':
      return r.openObjections > 0;
    case 'awaiting_rc':
      return r.status === 'approved' && r.stage !== 'rc_received';
    case 'finished':
      return r.stage === 'rc_received';
    default:
      return true;
  }
}

const customerRow = (c: Customer) => ({ id: c.id, name: c.fullName, phone: c.phone, city: c.city });

const leadRow = (l: LeadView) => ({
  id: l.id,
  name: l.fullName,
  phone: l.phone,
  interestedIn: l.modelOfInterest,
  status: l.status,
  source: l.source,
  enquiredOn: l.enquiryDate,
  nextFollowUpOn: l.nextFollowUpOn,
  existingCustomerId: l.customerId,
});

const bookingRow = (b: BookingView) => ({
  reference: b.reference,
  customer: b.customerName,
  car: `${b.model} ${b.variant}, ${b.colour}`,
  allocatedVehicle: b.vehicleLabel ?? 'none yet',
  status: b.status,
  handover: b.handoverStatus,
  bookedOn: b.bookingDate,
  ...(b.status === 'completed' ? { deliveredOn: b.completedOn } : {}),
  ...(isActiveBooking(b)
    ? { deliveryPlannedFor: b.delivery?.scheduledOn ?? b.expectedDeliveryDate, nextStepDueOn: b.journey?.nextDueOn, nextStepDaysLate: b.journey?.daysLate }
    : {}),
  ...(b.status === 'cancelled' ? { cancelledOn: b.cancelledOn } : {}),
  payable: b.payable,
  received: b.received,
  // A cancelled booking has nothing left to collect.
  outstanding: b.status === 'cancelled' ? 0 : b.outstanding,
});

const stockRow = (c: CatalogueItem, vehicles: VehicleView[]) => {
  const own = vehicles.filter((v) => v.variantId === c.variantId);
  return {
    model: c.model,
    variant: c.variant,
    fuel: c.fuelType,
    gearbox: c.transmission,
    indicativeExShowroomPrice: c.exShowroomPrice,
    readyInStock: c.inStock,
    readyColours: countColours(own.filter((v) => v.stockState === 'available')),
    awaitingInspection: c.awaitingInspection,
    inTransit: c.inTransit,
    inTransitColours: countColours(own.filter((v) => v.stockState === 'incoming')),
    bookingsWaitingForOne: c.waitingBookings,
    freeToBook: c.available,
  };
};

function countColours(vehicles: VehicleView[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const v of vehicles) counts[v.colour] = (counts[v.colour] ?? 0) + 1;
  return counts;
}

const invoiceRow = (i: InvoiceView) => ({
  invoiceNumber: i.invoiceNumber,
  date: i.invoiceDate,
  customer: i.customerName,
  booking: i.bookingReference,
  car: i.vehicleLabel,
  status: i.status,
  taxableAmount: i.taxableAmount,
  gst: `${i.gstRate}%: ${i.gstAmount}`,
  cess: `${i.cessRate}%: ${i.cessAmount}`,
  otherCharges: i.otherCharges,
  total: i.totalAmount,
  ...(i.status === 'active' ? { received: i.received, outstanding: i.outstanding, payment: i.paymentStatus } : { cancelledOn: i.cancelledOn }),
});

const candidateRow = (c: RegistrationCandidate) => ({
  booking: c.bookingReference,
  customer: c.customerName,
  car: `${c.model} ${c.variant}, ${c.colour}`,
  stage: 'not_started',
  delivered: c.bookingStatus === 'completed',
});

const registrationRow = (r: RegistrationView) => ({
  booking: r.bookingReference,
  customer: r.customerName,
  car: `${r.model} ${r.variant}, ${r.colour}`,
  stage: r.stage,
  delivered: r.bookingStatus === 'completed',
  rtoOffice: r.rtoOffice,
  registrationNumber: r.registrationNumber,
  applicationNumber: r.applicationNumber,
  submittedOn: r.submittedOn,
  decidedOn: r.decidedOn,
  rcReceivedOn: r.rcReceivedOn,
  missingDocuments: checklistProgress(r).missing.map((key) => key.replace(/_/g, ' ')),
  openObjections: r.remarks.filter((remark) => remark.objection && !remark.resolvedOn).map((remark) => ({ on: remark.recordedOn, text: remark.text })),
  fee: { status: r.feeStatus, amount: r.feeAmount },
});
