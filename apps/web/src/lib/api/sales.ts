import type {
  AdjustmentRequest,
  ApiListResponse,
  ApiResponse,
  BookingDetail,
  BookingStatus,
  BookingView,
  CatalogueItem,
  CompleteDeliveryRequest,
  ConvertQuotationRequest,
  CreateQuotationRequest,
  CustomerDocument,
  HandoverStatus,
  QuotationStatus,
  QuotationStatusRequest,
  QuotationView,
  RecordPaymentRequest,
  SalesOverview,
  UpdateBookingRequest,
  UpdateDeliveryRequest,
  UpdateQuotationRequest,
  Vehicle,
} from '@erp/shared-types';
import { apiDelete, apiGet, apiPatch, apiPost, withQuery } from './client';

/** Sales endpoints (/api/sales/*). Prices, balances and status rules are worked out by the API. */

const quotationPath = (id: string) => `/sales/quotations/${encodeURIComponent(id)}`;
const bookingPath = (id: string) => `/sales/bookings/${encodeURIComponent(id)}`;

// ---------------------------------------------------------------- overview

export async function getSalesOverview(signal?: AbortSignal): Promise<SalesOverview> {
  return (await apiGet<ApiResponse<SalesOverview>>('/sales/summary', { signal })).data;
}

export async function getCatalogue(signal?: AbortSignal): Promise<CatalogueItem[]> {
  return (await apiGet<ApiListResponse<CatalogueItem>>('/sales/catalogue', { signal })).data;
}

// ---------------------------------------------------------------- quotations

export interface QuotationFilters {
  search?: string;
  status?: QuotationStatus | '';
  customerId?: string;
  leadId?: string;
}

export async function listQuotations(filters: QuotationFilters, signal?: AbortSignal): Promise<QuotationView[]> {
  return (await apiGet<ApiListResponse<QuotationView>>(withQuery('/sales/quotations', { ...filters }), { signal })).data;
}

export async function getQuotation(id: string, signal?: AbortSignal): Promise<QuotationView> {
  return (await apiGet<ApiResponse<QuotationView>>(quotationPath(id), { signal })).data;
}

export async function createQuotation(input: CreateQuotationRequest): Promise<QuotationView> {
  return (await apiPost<ApiResponse<QuotationView>>('/sales/quotations', input)).data;
}

export async function updateQuotation(id: string, changes: UpdateQuotationRequest): Promise<QuotationView> {
  return (await apiPatch<ApiResponse<QuotationView>>(quotationPath(id), changes)).data;
}

export async function setQuotationStatus(id: string, status: QuotationStatusRequest['status']): Promise<QuotationView> {
  return (await apiPost<ApiResponse<QuotationView>>(`${quotationPath(id)}/status`, { status })).data;
}

export async function convertQuotation(id: string, input: ConvertQuotationRequest): Promise<BookingDetail> {
  return (await apiPost<ApiResponse<BookingDetail>>(`${quotationPath(id)}/convert`, input)).data;
}

export function deleteQuotation(id: string): Promise<void> {
  return apiDelete(quotationPath(id));
}

// ---------------------------------------------------------------- bookings

export interface BookingFilters {
  search?: string;
  status?: BookingStatus | '';
  handoverStatus?: HandoverStatus | '';
  customerId?: string;
}

export async function listBookings(filters: BookingFilters, signal?: AbortSignal): Promise<BookingView[]> {
  return (await apiGet<ApiListResponse<BookingView>>(withQuery('/sales/bookings', { ...filters }), { signal })).data;
}

/** Bookings of one customer (used by the CRM customer profile). */
export function listCustomerBookings(customerId: string, signal?: AbortSignal): Promise<BookingView[]> {
  return listBookings({ customerId }, signal);
}

export async function getBooking(id: string, signal?: AbortSignal): Promise<BookingDetail> {
  return (await apiGet<ApiResponse<BookingDetail>>(bookingPath(id), { signal })).data;
}

export async function updateBooking(id: string, changes: UpdateBookingRequest): Promise<BookingDetail> {
  return (await apiPatch<ApiResponse<BookingDetail>>(bookingPath(id), changes)).data;
}

export async function setCustomerDocument(id: string, key: CustomerDocument, done: boolean): Promise<BookingDetail> {
  return (await apiPatch<ApiResponse<BookingDetail>>(`${bookingPath(id)}/documents/${key}`, { done })).data;
}

export async function cancelBooking(id: string, reason: string): Promise<BookingDetail> {
  return (await apiPost<ApiResponse<BookingDetail>>(`${bookingPath(id)}/cancel`, { reason })).data;
}

export function deleteBooking(id: string): Promise<void> {
  return apiDelete(bookingPath(id));
}

export async function listAllocationOptions(id: string, signal?: AbortSignal): Promise<Vehicle[]> {
  return (await apiGet<ApiListResponse<Vehicle>>(`${bookingPath(id)}/allocation-options`, { signal })).data;
}

export async function allocateVehicle(id: string, vehicleId: string): Promise<BookingDetail> {
  return (await apiPost<ApiResponse<BookingDetail>>(`${bookingPath(id)}/allocate`, { vehicleId })).data;
}

export async function recordPayment(id: string, input: RecordPaymentRequest): Promise<BookingDetail> {
  return (await apiPost<ApiResponse<BookingDetail>>(`${bookingPath(id)}/payments`, input)).data;
}

export async function addAdjustment(id: string, input: AdjustmentRequest): Promise<BookingDetail> {
  return (await apiPost<ApiResponse<BookingDetail>>(`${bookingPath(id)}/adjustments`, input)).data;
}

export async function updateDelivery(id: string, changes: UpdateDeliveryRequest): Promise<BookingDetail> {
  return (await apiPatch<ApiResponse<BookingDetail>>(`${bookingPath(id)}/delivery`, changes)).data;
}

export async function completeDelivery(id: string, input: CompleteDeliveryRequest): Promise<BookingDetail> {
  return (await apiPost<ApiResponse<BookingDetail>>(`${bookingPath(id)}/deliver`, input)).data;
}
