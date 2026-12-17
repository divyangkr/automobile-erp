import type {
  CancelInvoiceRequest,
  CreateExpenseRequest,
  CreateGstRateRequest,
  CreateInvoiceRequest,
  ExpenseCategory,
  FuelType,
  InvoicePaymentStatus,
  InvoiceStatus,
  PaymentMode,
  RecordInvoicePaymentRequest,
  UpdateGstRateRequest,
} from '@erp/shared-types';
import type { Schema } from '../../common/validation/schema';
import { PAYMENT_MODES } from '../sales/sales.schema';

/** Request schemas for /api/finance. Cross-record rules are in the services. */

const MAX_AMOUNT = 10_00_00_000;
const FUEL_TYPES: readonly FuelType[] = ['petrol', 'diesel', 'cng', 'electric', 'hybrid'];
export const EXPENSE_CATEGORIES: readonly ExpenseCategory[] = [
  'rent',
  'salaries',
  'utilities',
  'marketing',
  'maintenance',
  'transport',
  'office',
  'other',
];

export const createInvoiceSchema: Schema<CreateInvoiceRequest> = {
  bookingId: { type: 'string', label: 'Booking' },
  invoiceDate: { type: 'string', format: 'date', label: 'Invoice date', optional: true },
  notes: { type: 'string', maxLength: 1000, optional: true },
};

export const cancelInvoiceSchema: Schema<CancelInvoiceRequest> = {
  reason: { type: 'string', minLength: 3, maxLength: 500 },
};

export const recordPaymentSchema: Schema<RecordInvoicePaymentRequest> = {
  invoiceId: { type: 'string', label: 'Invoice' },
  amount: { type: 'number', integer: true, min: 1, max: MAX_AMOUNT },
  mode: { type: 'enum', values: PAYMENT_MODES, label: 'Payment mode' },
  receivedOn: { type: 'string', format: 'date', label: 'Received date' },
  reference: { type: 'string', maxLength: 100, label: 'Transaction reference', optional: true },
};

export const expenseSchema: Schema<CreateExpenseRequest> = {
  category: { type: 'enum', values: EXPENSE_CATEGORIES },
  description: { type: 'string', minLength: 3, maxLength: 200 },
  amount: { type: 'number', integer: true, min: 1, max: MAX_AMOUNT },
  expenseDate: { type: 'string', format: 'date', label: 'Expense date', optional: true },
  paid: { type: 'boolean', optional: true },
  paidTo: { type: 'string', maxLength: 100, label: 'Paid to', optional: true },
  mode: { type: 'enum', values: PAYMENT_MODES, label: 'Payment mode', optional: true },
  reference: { type: 'string', maxLength: 100, optional: true },
};

const percent = (label: string) => ({ type: 'number', min: 0, max: 100, label }) as const;

export const createGstRateSchema: Schema<CreateGstRateRequest> = {
  model: { type: 'string', maxLength: 60 },
  fuelType: { type: 'enum', values: FUEL_TYPES, label: 'Fuel type', optional: true },
  gstRate: percent('GST rate'),
  cessRate: percent('Cess rate'),
  notes: { type: 'string', maxLength: 300, optional: true },
};

export const updateGstRateSchema: Schema<UpdateGstRateRequest> = {
  gstRate: { ...percent('GST rate'), optional: true },
  cessRate: { ...percent('Cess rate'), optional: true },
  notes: { type: 'string', maxLength: 300, optional: true },
};

// ---------------------------------------------------------------- queries

const dateFilter = (label: string) => ({ type: 'string', format: 'date', label, optional: true }) as const;

export interface InvoiceQuery {
  search?: string;
  status?: InvoiceStatus;
  paymentStatus?: InvoicePaymentStatus;
  from?: string;
  to?: string;
}

export const invoiceQuerySchema: Schema<InvoiceQuery> = {
  search: { type: 'string', maxLength: 100, optional: true },
  status: { type: 'enum', values: ['active', 'cancelled'], optional: true },
  paymentStatus: { type: 'enum', values: ['unpaid', 'partially_paid', 'paid'], label: 'Payment status', optional: true },
  from: dateFilter('From'),
  to: dateFilter('To'),
};

export interface PaymentQuery {
  search?: string;
  mode?: PaymentMode;
  invoiceId?: string;
  from?: string;
  to?: string;
}

export const paymentQuerySchema: Schema<PaymentQuery> = {
  search: { type: 'string', maxLength: 100, optional: true },
  mode: { type: 'enum', values: PAYMENT_MODES, optional: true },
  invoiceId: { type: 'string', optional: true },
  from: dateFilter('From'),
  to: dateFilter('To'),
};

export interface ExpenseQuery {
  search?: string;
  category?: ExpenseCategory;
  /** paid: paid and dated. due: due payments (unpaid or undated). */
  status?: 'paid' | 'due';
  from?: string;
  to?: string;
}

export const expenseQuerySchema: Schema<ExpenseQuery> = {
  search: { type: 'string', maxLength: 100, optional: true },
  category: { type: 'enum', values: EXPENSE_CATEGORIES, optional: true },
  status: { type: 'enum', values: ['paid', 'due'], optional: true },
  from: dateFilter('From'),
  to: dateFilter('To'),
};
