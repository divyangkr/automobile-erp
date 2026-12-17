import type { BaseRecord, IsoDate } from './records';
import type { DateRange, TaskUrgency } from './dashboard';
import type { FuelType } from './inventory';

/**
 * Finance models: customer invoices (one per booking), payments, expenses and the demo GST rate table.
 * Rules are documented in docs/architecture.md, "Finance". Amounts are whole rupees.
 */

// ---------------------------------------------------------------- GST rates

/**
 * One row of the GST rate table. A row for a model and fuel type wins over a row for the model alone.
 * The seeded rates are illustrative for the demo, not verified current tax rates.
 */
export interface GstRate extends BaseRecord {
  model: string;
  /** Leave out to cover every fuel type of the model. */
  fuelType?: FuelType;
  /** GST percentage, e.g. 18. */
  gstRate: number;
  /** Compensation cess percentage on top of GST, e.g. 0. */
  cessRate: number;
  notes?: string;
}

export interface CreateGstRateRequest {
  model: string;
  fuelType?: FuelType;
  gstRate: number;
  cessRate: number;
  notes?: string;
}

export interface UpdateGstRateRequest {
  gstRate?: number;
  cessRate?: number;
  notes?: string | null;
}

/** The rate applied to a sale, and where it came from. */
export interface AppliedGstRate {
  gstRate: number;
  cessRate: number;
  /** The table row used; absent when the default rate applied. */
  rateId?: string;
}

// ---------------------------------------------------------------- invoices

/** Stored status. Cancelled invoices stay on record; a new one can then be raised for the booking. */
export type InvoiceStatus = 'active' | 'cancelled';

/** Worked out from payments against the booking. */
export type InvoicePaymentStatus = 'unpaid' | 'partially_paid' | 'paid';

/**
 * A customer invoice for a vehicle sale. Created from a Sales booking (allocated or completed) and fixed at
 * issue: amounts are copied from the booking's agreed price and the GST rate table on the invoice date.
 */
export interface Invoice extends BaseRecord {
  /** "INV/26-27/0001": Indian financial year and running number. Unique. */
  invoiceNumber: string;
  bookingId: string;
  customerId: string;
  vehicleId: string;
  invoiceDate: IsoDate;
  /** Vehicle, accessories and extended warranty, less discount, plus adjustments: the dealership's sale, GST included. */
  saleValue: number;
  /** Sale value before GST and cess. */
  taxableAmount: number;
  gstRate: number;
  gstAmount: number;
  cessRate: number;
  cessAmount: number;
  /** Registration, insurance and other charges collected on behalf of others (no GST here). */
  otherCharges: number;
  /** saleValue + otherCharges: the booking's agreed price (total plus adjustments). */
  totalAmount: number;
  status: InvoiceStatus;
  cancelledOn?: IsoDate;
  cancellationReason?: string;
  notes?: string;
}

/** An invoice as listed (GET /api/finance/invoices). */
export interface InvoiceView extends Invoice {
  customerName: string;
  customerPhone?: string;
  bookingReference: string;
  /** "Sedan VX · Midnight Black". */
  vehicleLabel: string;
  vin?: string;
  received: number;
  outstanding: number;
  paymentStatus: InvoicePaymentStatus;
}

/** GET /api/finance/invoices/:id */
export interface InvoiceDetail extends InvoiceView {
  payments: Payment[];
  /** Price lines from the booking (for display). */
  lines: InvoiceLine[];
}

export interface InvoiceLine {
  label: string;
  amount: number;
}

/** POST /api/finance/invoices */
export interface CreateInvoiceRequest {
  bookingId: string;
  invoiceDate?: IsoDate;
  notes?: string;
}

/** POST /api/finance/invoices/:id/cancel */
export interface CancelInvoiceRequest {
  reason: string;
}

/** A booking that can be invoiced (GET /api/finance/invoiceable-bookings). */
export interface InvoiceableBooking {
  bookingId: string;
  reference: string;
  customerName: string;
  vehicleLabel: string;
  status: string;
  totalAmount: number;
  received: number;
  /** GST and cess that would apply today. */
  rate: AppliedGstRate;
}

// ---------------------------------------------------------------- payments

export type PaymentMode = 'cash' | 'upi' | 'cheque' | 'bank_transfer' | 'card' | 'loan';

/** The booking amount is recorded on its own; everything after it is a "payment". */
export type PaymentPurpose = 'booking_amount' | 'payment';

/**
 * A customer receipt. Every payment belongs to a booking; once the booking is invoiced its payments are linked
 * to the invoice too (payments made before the invoice count towards it).
 */
export interface Payment extends BaseRecord {
  customerId: string;
  bookingId?: string;
  invoiceId?: string;
  /** Defaults to "payment". */
  purpose?: PaymentPurpose;
  /** Whole rupees. */
  amount: number;
  mode: PaymentMode;
  receivedOn: IsoDate;
  /** UTR, cheque number or similar. */
  reference?: string;
}

/** POST /api/finance/payments: a payment against an invoice. */
export interface RecordInvoicePaymentRequest {
  invoiceId: string;
  amount: number;
  mode: PaymentMode;
  receivedOn: IsoDate;
  reference?: string;
}

/** A payment as listed in Finance. */
export interface PaymentView extends Payment {
  customerName: string;
  bookingReference?: string;
  invoiceNumber?: string;
}

// ---------------------------------------------------------------- expenses

export type ExpenseCategory =
  | 'rent'
  | 'salaries'
  | 'utilities'
  | 'marketing'
  | 'maintenance'
  | 'transport'
  | 'office'
  | 'other';

/** A dealership running cost. Basic records only; no accounting ledger. */
export interface Expense extends BaseRecord {
  category: ExpenseCategory;
  description: string;
  amount: number;
  /** When it was paid (or billed, for one not paid yet). Optional: an expense without a date is a due payment. */
  expenseDate?: IsoDate;
  /** False until it is paid. Unpaid or undated expenses are due payments (payables), not spending. */
  paid: boolean;
  paidTo?: string;
  mode?: PaymentMode;
  reference?: string;
}

export interface CreateExpenseRequest {
  category: ExpenseCategory;
  description: string;
  amount: number;
  expenseDate?: IsoDate;
  /** Default true. */
  paid?: boolean;
  paidTo?: string;
  mode?: PaymentMode;
  reference?: string;
}

export type UpdateExpenseRequest = {
  [K in keyof CreateExpenseRequest]?: CreateExpenseRequest[K] | null;
};

// ---------------------------------------------------------------- summary

/** GET /api/finance/summary?from=&to= */
export interface FinanceSummary {
  range: DateRange;
  /** Active invoices dated in the range. */
  invoiced: { count: number; totalAmount: number; /** Paid so far on these invoices. */ received: number; taxableAmount: number; gstAmount: number; cessAmount: number };
  /** Payments received in the range (all customer receipts). */
  collected: { count: number; amount: number };
  /** Current: outstanding on active invoices, whatever the range, with its age (days since the invoice date). */
  receivables: {
    invoices: number;
    amount: number;
    unpaid: number;
    partiallyPaid: number;
    ageing: { upTo15Days: number; from16To30Days: number; over30Days: number };
  };
  /** Current: due expense payments (unpaid or undated), whatever the range. */
  payables: { count: number; amount: number };
  /** Bookings allocated or delivered without an active invoice (current). */
  toInvoice: number;
  /** Paid expenses dated in the range. */
  expenses: { count: number; amount: number; byCategory: { category: ExpenseCategory; amount: number }[] };
}

// ---------------------------------------------------------------- to do

export type FinanceTaskType = 'issue_invoice' | 'collect_payment' | 'pay_bill';

/** GET /api/finance/tasks: one thing for Accounts to do, as of today. */
export interface FinanceTask {
  /** Unique, e.g. "pay_bill:EXP-0015". */
  id: string;
  type: FinanceTaskType;
  title: string;
  detail: string;
  /** To invoice, still owed, or to pay. */
  amount: number;
  dueOn: IsoDate;
  urgency: TaskUrgency;
  /** The booking to invoice, the invoice to collect on, or the expense to pay. */
  recordId: string;
}

// ---------------------------------------------------------------- forecast

export type ExpenditureGroup = 'vehicles' | 'salaries' | 'rent' | 'gst' | 'running';

export interface PlannedExpense {
  key: string;
  label: string;
  group: ExpenditureGroup;
  dueOn: IsoDate;
  amount: number;
  /** How much of it the reserve covers, paying in due-date order. */
  covered: number;
}

export type InflowSource = 'deliveries' | 'receivables' | 'advances';

/** GET /api/finance/forecast: cash expected in and out next month, worked out from the records. */
export interface FinanceForecast {
  /** "2027-01". */
  month: string;
  /** Cash set aside. A fixed sample figure: the ERP holds no bank balance. */
  reserve: number;
  /** Expected expenditure. */
  requirement: number;
  /** What the reserve does not cover. */
  gap: number;
  /** Share of the requirement the reserve covers. */
  coveredPercent: number;
  /** In due-date order. */
  expenses: PlannedExpense[];
  inflows: { source: InflowSource; amount: number }[];
  inflowTotal: number;
  /** Inflows less expected expenditure. */
  net: number;
}
