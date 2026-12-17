import type { Booking, GstRate, IsoDate, MonthTarget, MonthTargets, Payment, Permission, TargetStatus, TestDrive } from '@erp/shared-types';
import { inRange, monthToDate } from '../../common/dates';
import { bookingRate, revenueOf } from '../sales/sales.calculations';
import { isCompletedSale } from './dashboard.calculations';

/**
 * This month against its targets. The targets are set here. Progress is counted from the records, except what the ERP
 * does not record: service revenue, job cards and financing commission are fixed sample figures.
 */
export const MONTHLY_TARGETS = {
  salesRevenue: 75_00_000,
  serviceRevenue: 9_00_000,
  financingRevenue: 2_50_000,
  deliveries: 8,
  bookings: 10,
  testDrives: 20,
  jobCards: 120,
  loans: 5,
} as const;

export const SAMPLE_ACTUALS = { serviceRevenue: 2_40_000, financingRevenue: 85_000, jobCards: 34 } as const;

const percentOf = (actual: number, target: number) => (target > 0 ? Math.round((actual / target) * 100) : 0);

/** Within a point of the share of the month gone is on track. */
export function targetStatus(actual: number, target: number, pacePercent: number): TargetStatus {
  const gap = percentOf(actual, target) - pacePercent;
  return gap > 1 ? 'ahead' : gap < -1 ? 'behind' : 'on_track';
}

export interface TargetsInput {
  bookings: Booking[];
  testDrives: TestDrive[];
  payments: Payment[];
  gstRates: GstRate[];
}

export function monthTargets(data: TargetsInput, today: IsoDate, permissions: readonly Permission[]): MonthTargets {
  const can = (permission: Permission) => permissions.includes(permission);
  const range = monthToDate(today);
  const month = today.slice(0, 7);
  const day = Number(today.slice(8));
  const days = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  const pacePercent = Math.round((day / days) * 100);
  const build = (target: Omit<MonthTarget, 'status'>): MonthTarget => ({ ...target, status: targetStatus(target.actual, target.target, pacePercent) });

  const delivered = data.bookings.filter(isCompletedSale).filter((b) => inRange(b.completedOn, range));
  const targets: MonthTarget[] = [];
  let total: MonthTarget | undefined;
  let revenueToDate: number[] | undefined;

  if (can('invoices:read')) {
    const sales = delivered.map((b) => ({ day: Number(b.completedOn.slice(8)), amount: revenueOf(b, bookingRate(b, data.gstRates)) }));
    const salesBy = (until: number) => sales.filter((s) => s.day <= until).reduce((sum, s) => sum + s.amount, 0);
    const sample = SAMPLE_ACTUALS.serviceRevenue + SAMPLE_ACTUALS.financingRevenue;
    targets.push(
      build({ id: 'sales-revenue', label: 'Sales revenue', department: 'sales', actual: salesBy(day), target: MONTHLY_TARGETS.salesRevenue, kind: 'money' }),
      build({ id: 'service-revenue', label: 'Service revenue', department: 'service', actual: SAMPLE_ACTUALS.serviceRevenue, target: MONTHLY_TARGETS.serviceRevenue, kind: 'money', sample: true }),
      build({ id: 'financing-revenue', label: 'Financing revenue', department: 'finance', actual: SAMPLE_ACTUALS.financingRevenue, target: MONTHLY_TARGETS.financingRevenue, kind: 'money', sample: true }),
    );
    total = build({
      id: 'total-revenue',
      label: 'Total revenue',
      actual: salesBy(day) + sample,
      target: MONTHLY_TARGETS.salesRevenue + MONTHLY_TARGETS.serviceRevenue + MONTHLY_TARGETS.financingRevenue,
      kind: 'money',
    });
    // Sales on the day of delivery; the sample figures have no dates, so they are spread evenly.
    revenueToDate = Array.from({ length: day }, (_, i) => salesBy(i + 1) + Math.round((sample * (i + 1)) / day));
  }
  if (can('bookings:read')) {
    const booked = data.bookings.filter((b) => b.status !== 'cancelled' && inRange(b.bookingDate, range)).length;
    targets.push(
      build({ id: 'deliveries', label: 'Units delivered', department: 'sales', actual: delivered.length, target: MONTHLY_TARGETS.deliveries, kind: 'count', unit: 'units' }),
      build({ id: 'bookings', label: 'New bookings', department: 'sales', actual: booked, target: MONTHLY_TARGETS.bookings, kind: 'count', unit: 'bookings' }),
    );
  }
  if (can('leads:read')) {
    const driven = data.testDrives.filter((t) => t.status === 'completed' && inRange(t.scheduledOn, range)).length;
    targets.push(build({ id: 'test-drives', label: 'Test drives', department: 'crm', actual: driven, target: MONTHLY_TARGETS.testDrives, kind: 'count', unit: 'drives' }));
  }
  if (can('invoices:read')) {
    // One loan per booking, however many payments it came in. A booking amount is the customer's own money.
    const loans = new Set(data.payments.filter((p) => p.mode === 'loan' && p.purpose !== 'booking_amount' && inRange(p.receivedOn, range)).map((p) => p.bookingId ?? p.id)).size;
    targets.push(
      build({ id: 'service-jobs', label: 'Job cards', department: 'service', actual: SAMPLE_ACTUALS.jobCards, target: MONTHLY_TARGETS.jobCards, kind: 'count', unit: 'job cards', sample: true }),
      build({ id: 'loans', label: 'Loans disbursed', department: 'finance', actual: loans, target: MONTHLY_TARGETS.loans, kind: 'count', unit: 'loans' }),
    );
  }
  return { month, day, days, pacePercent, targets, ...(total && { total }), ...(revenueToDate && { revenueToDate }) };
}
