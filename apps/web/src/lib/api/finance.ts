import type {
  ApiListResponse,
  ApiResponse,
  CreateExpenseRequest,
  CreateGstRateRequest,
  CreateInvoiceRequest,
  DateRange,
  Expense,
  ExpenseCategory,
  FinanceForecast,
  FinanceSummary,
  FinanceTask,
  GstRate,
  InvoiceableBooking,
  InvoiceDetail,
  InvoicePaymentStatus,
  InvoiceStatus,
  InvoiceView,
  Payment,
  PaymentMode,
  PaymentView,
  RecordInvoicePaymentRequest,
  UpdateExpenseRequest,
  UpdateGstRateRequest,
} from '@erp/shared-types';
import { apiDelete, apiGet, apiPatch, apiPost, withQuery } from './client';

/**
 * Finance endpoints (/api/finance/*). Invoices are created from bookings and cancelled, never edited. Payments are
 * the same records Sales shows on a booking.
 */

const invoicePath = (id: string) => `/finance/invoices/${encodeURIComponent(id)}`;
const expensePath = (id: string) => `/finance/expenses/${encodeURIComponent(id)}`;
const ratePath = (id: string) => `/finance/gst-rates/${encodeURIComponent(id)}`;

export async function getFinanceSummary(range: DateRange, signal?: AbortSignal): Promise<FinanceSummary> {
  return (await apiGet<ApiResponse<FinanceSummary>>(withQuery('/finance/summary', { ...range }), { signal })).data;
}

/** Bookings to invoice, balances to collect and bills to pay, longest wait first. */
export async function listFinanceTasks(signal?: AbortSignal): Promise<FinanceTask[]> {
  return (await apiGet<ApiListResponse<FinanceTask>>('/finance/tasks', { signal })).data;
}

/** Cash expected in and out next month. */
export async function getFinanceForecast(signal?: AbortSignal): Promise<FinanceForecast> {
  return (await apiGet<ApiResponse<FinanceForecast>>('/finance/forecast', { signal })).data;
}

// ---------------------------------------------------------------- invoices

export interface InvoiceFilters {
  search?: string;
  status?: InvoiceStatus;
  paymentStatus?: InvoicePaymentStatus;
  from?: string;
  to?: string;
}

export async function listInvoices(filters: InvoiceFilters = {}, signal?: AbortSignal): Promise<InvoiceView[]> {
  return (await apiGet<ApiListResponse<InvoiceView>>(withQuery('/finance/invoices', { ...filters }), { signal })).data;
}

export async function getInvoice(id: string, signal?: AbortSignal): Promise<InvoiceDetail> {
  return (await apiGet<ApiResponse<InvoiceDetail>>(invoicePath(id), { signal })).data;
}

export async function listInvoiceableBookings(signal?: AbortSignal): Promise<InvoiceableBooking[]> {
  return (await apiGet<ApiListResponse<InvoiceableBooking>>('/finance/invoiceable-bookings', { signal })).data;
}

export async function createInvoice(input: CreateInvoiceRequest): Promise<InvoiceDetail> {
  return (await apiPost<ApiResponse<InvoiceDetail>>('/finance/invoices', input)).data;
}

export async function cancelInvoice(id: string, reason: string): Promise<InvoiceDetail> {
  return (await apiPost<ApiResponse<InvoiceDetail>>(`${invoicePath(id)}/cancel`, { reason })).data;
}

// ---------------------------------------------------------------- payments

export interface PaymentFilters {
  search?: string;
  mode?: PaymentMode;
  invoiceId?: string;
  from?: string;
  to?: string;
}

export async function listPayments(filters: PaymentFilters = {}, signal?: AbortSignal): Promise<PaymentView[]> {
  return (await apiGet<ApiListResponse<PaymentView>>(withQuery('/finance/payments', { ...filters }), { signal })).data;
}

export async function recordInvoicePayment(input: RecordInvoicePaymentRequest): Promise<Payment> {
  return (await apiPost<ApiResponse<Payment>>('/finance/payments', input)).data;
}

// ---------------------------------------------------------------- expenses

export interface ExpenseFilters {
  search?: string;
  category?: ExpenseCategory;
  /** paid, or due (unpaid or undated). */
  status?: 'paid' | 'due';
  from?: string;
  to?: string;
}

export async function listExpenses(filters: ExpenseFilters = {}, signal?: AbortSignal): Promise<Expense[]> {
  return (await apiGet<ApiListResponse<Expense>>(withQuery('/finance/expenses', { ...filters }), { signal })).data;
}

export async function createExpense(input: CreateExpenseRequest): Promise<Expense> {
  return (await apiPost<ApiResponse<Expense>>('/finance/expenses', input)).data;
}

export async function updateExpense(id: string, changes: UpdateExpenseRequest): Promise<Expense> {
  return (await apiPatch<ApiResponse<Expense>>(expensePath(id), changes)).data;
}

export function deleteExpense(id: string): Promise<void> {
  return apiDelete(expensePath(id));
}

// ---------------------------------------------------------------- GST rates

export async function listGstRates(signal?: AbortSignal): Promise<GstRate[]> {
  return (await apiGet<ApiListResponse<GstRate>>('/finance/gst-rates', { signal })).data;
}

export async function createGstRate(input: CreateGstRateRequest): Promise<GstRate> {
  return (await apiPost<ApiResponse<GstRate>>('/finance/gst-rates', input)).data;
}

export async function updateGstRate(id: string, changes: UpdateGstRateRequest): Promise<GstRate> {
  return (await apiPatch<ApiResponse<GstRate>>(ratePath(id), changes)).data;
}

export function deleteGstRate(id: string): Promise<void> {
  return apiDelete(ratePath(id));
}
