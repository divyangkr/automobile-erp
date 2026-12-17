import type { BookingStatus } from './sales';
import type { ErpModuleKey } from './modules';
import type { IsoDate } from './records';

/**
 * Dashboard API responses (GET /api/dashboard/*).
 * Business rules behind each figure are documented in docs/architecture.md, "Dashboard".
 */

export type TrendDirection = 'up' | 'down' | 'flat';

/** Inclusive date range, both ends "YYYY-MM-DD". */
export interface DateRange {
  from: IsoDate;
  to: IsoDate;
}

/** GET /api/dashboard/sales: completed sales (bookings whose vehicle was delivered) in the range. */
export interface SalesSummary {
  range: DateRange;
  /** Revenue excluding GST of the sales, by delivery date. Whole rupees. */
  revenue: number;
  /** GST included in the same sales. Not part of revenue. */
  gstAmount: number;
  /** Number of completed sales (one booking = one vehicle). */
  salesCount: number;
  /** Customer payments received in the range. */
  collected: number;
  /** Outstanding on active invoices today, whatever the range. */
  receivables: number;
  /** Active invoices dated in the range: their total, and how much of it has been paid so far. */
  invoiced: { total: number; received: number };
  /** Newest first, at most 8. */
  recentSales: RecentSale[];
}

export interface RecentSale {
  bookingId: string;
  /** Booking reference, e.g. "BK/26-27/0012". */
  reference: string;
  deliveredOn: IsoDate;
  customerName: string;
  model: string;
  variant: string;
  salesExecutiveName?: string;
  /** Revenue excluding GST. */
  amount: number;
}

/** GET /api/dashboard/bookings: bookings made in the range. */
export interface BookingsSummary {
  range: DateRange;
  /** Bookings in the range, excluding cancelled ones. */
  bookingsCount: number;
  /** Newest first, at most 8, any status. */
  recentBookings: RecentBooking[];
}

export interface RecentBooking {
  bookingId: string;
  reference: string;
  bookingDate: IsoDate;
  customerName: string;
  model: string;
  variant: string;
  colour: string;
  /** Advance paid at booking. Not revenue. */
  bookingAmount: number;
  status: BookingStatus;
  salesExecutiveName?: string;
}

/** GET /api/dashboard/leads */
export interface LeadsSummary {
  range: DateRange;
  /** Current open enquiries: status new, contacted or interested. Not affected by the range. */
  activeLeads: number;
  /** Leads whose enquiry date is in the range, any status. */
  newLeads: number;
  /** Current follow-ups still to do (CRM status pending). Not affected by the range. */
  pendingFollowUps: number;
  /** Of those, the ones due before today. */
  overdueFollowUps: number;
}

/** GET /api/dashboard/stock: current position, never date-filtered. */
export interface StockSummary {
  /** Vehicles physically in the yard and not allotted to a customer. */
  inStock: number;
  inTransit: number;
  /** Arrived but not yet through the Inventory inspection (includes failed inspections). */
  awaitingInspection: number;
  /** Reserved for a booking (Sales allocation). */
  allotted: number;
  thresholds: {
    /** A model is low on stock when its in-stock count is at or below this. */
    lowStock: number;
    /** A model is in high demand when its demand is at or above this. */
    highDemand: number;
  };
  /** One row per model, sorted by model name. */
  models: ModelStock[];
}

export interface ModelStock {
  model: string;
  inStock: number;
  inTransit: number;
  /** Active leads whose model of interest is this model. */
  activeLeads: number;
  /** Pending or confirmed bookings still waiting for a vehicle. */
  openBookings: number;
  /** activeLeads + openBookings */
  demand: number;
  lowStock: boolean;
  highDemand: boolean;
}

export type PendingTaskType =
  | 'lead_follow_up'
  | 'test_drive'
  | 'allot_vehicle'
  | 'issue_invoice'
  | 'collect_payment'
  | 'deliver_vehicle';

export type TaskUrgency = 'overdue' | 'due_today' | 'upcoming';

export interface PendingTask {
  /** Stable key, e.g. "lead_follow_up:LEAD-0004". */
  id: string;
  type: PendingTaskType;
  title: string;
  detail: string;
  /** Module the work belongs to, used for the link. */
  module: Exclude<ErpModuleKey, 'dashboard' | 'admin'>;
  dueOn: IsoDate;
  urgency: TaskUrgency;
  /** Id of the follow-up, lead, test drive, booking or invoice the task is about. */
  recordId: string;
  /** Booking tasks: the lead the sale came from, so users who can read leads work on it from the deal page. */
  leadId?: string;
}

/** GET /api/dashboard/tasks: open work the signed-in user's role can act on. */
export interface TasksSummary {
  /** The date urgency was worked out against (India time). */
  today: IsoDate;
  total: number;
  overdue: number;
  /** Most urgent first: by due date, then title. */
  tasks: PendingTask[];
}

/** One series in the daily activity chart. Each needs read access to its records. */
export type ActivitySeries = 'enquiries' | 'bookings' | 'deliveries' | 'collected';

/** What happened on one day. A series the role cannot read is left out. */
export interface DailyActivity {
  date: IsoDate;
  /** New enquiries (leads) by enquiry date. */
  enquiries?: number;
  /** Bookings made (not cancelled) by booking date. */
  bookings?: number;
  /** Completed sales by delivery date. */
  deliveries?: number;
  /** Payments received that day, in rupees. */
  collected?: number;
}

/** GET /api/dashboard/activity: one entry per day in the range, oldest first. */
export interface ActivitySummary {
  range: DateRange;
  /** The series this role may see, in chart order. */
  series: ActivitySeries[];
  days: DailyActivity[];
}

// ---------------------------------------------------------------- month targets

export type TargetStatus = 'ahead' | 'on_track' | 'behind';
export type TargetDepartment = 'sales' | 'service' | 'finance' | 'crm';

/** Progress this month against one monthly target. */
export interface MonthTarget {
  id: string;
  label: string;
  /** Left out on the total. */
  department?: TargetDepartment;
  actual: number;
  target: number;
  /** money: rupees; count: a number with its unit. */
  kind: 'money' | 'count';
  unit?: string;
  /** Share of the target reached, against the share of the month gone. */
  status: TargetStatus;
  /** The actual is a fixed sample figure: the ERP has no records for it (service, financing commission). */
  sample?: boolean;
}

/** GET /api/dashboard/targets: the current month, whatever period the page shows. */
export interface MonthTargets {
  /** "2026-12". */
  month: string;
  /** Day of the month today, and how many days it has. */
  day: number;
  days: number;
  /** Share of the month gone, in percent. */
  pacePercent: number;
  /** Only the targets whose records the role may read. */
  targets: MonthTarget[];
  /** Sales, service and financing revenue together. Needs invoices:read, like the next one. */
  total?: MonthTarget;
  /** Total revenue so far at the end of each day, from the 1st to today. */
  revenueToDate?: number[];
}
