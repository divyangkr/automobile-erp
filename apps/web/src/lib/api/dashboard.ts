import type {
  ActivitySummary,
  ApiResponse,
  BookingsSummary,
  DateRange,
  LeadsSummary,
  MonthTargets,
  SalesSummary,
  StockSummary,
  TasksSummary,
  TeamSummary,
} from '@erp/shared-types';
import { apiGet } from './client';

/** Dashboard endpoints (GET /api/dashboard/*). Business rules live in the API. */

function rangeQuery(range: DateRange): string {
  return `?${new URLSearchParams({ from: range.from, to: range.to }).toString()}`;
}

export async function getSalesSummary(range: DateRange, signal?: AbortSignal): Promise<SalesSummary> {
  return (await apiGet<ApiResponse<SalesSummary>>(`/dashboard/sales${rangeQuery(range)}`, { signal })).data;
}

export async function getBookingsSummary(range: DateRange, signal?: AbortSignal): Promise<BookingsSummary> {
  return (await apiGet<ApiResponse<BookingsSummary>>(`/dashboard/bookings${rangeQuery(range)}`, { signal })).data;
}

export async function getLeadsSummary(range: DateRange, signal?: AbortSignal): Promise<LeadsSummary> {
  return (await apiGet<ApiResponse<LeadsSummary>>(`/dashboard/leads${rangeQuery(range)}`, { signal })).data;
}

export async function getStockSummary(signal?: AbortSignal): Promise<StockSummary> {
  return (await apiGet<ApiResponse<StockSummary>>('/dashboard/stock', { signal })).data;
}

export async function getPendingTasks(signal?: AbortSignal): Promise<TasksSummary> {
  return (await apiGet<ApiResponse<TasksSummary>>('/dashboard/tasks', { signal })).data;
}

/** This month against its targets; only those whose records the role can read. */
export async function getMonthTargets(signal?: AbortSignal): Promise<MonthTargets> {
  return (await apiGet<ApiResponse<MonthTargets>>('/dashboard/targets', { signal })).data;
}

export async function getTeamSummary(signal?: AbortSignal): Promise<TeamSummary> {
  return (await apiGet<ApiResponse<TeamSummary>>('/dashboard/team', { signal })).data;
}

/** What happened each day of the range; series the role cannot read are left out. */
export async function getActivity(range: DateRange, signal?: AbortSignal): Promise<ActivitySummary> {
  return (await apiGet<ApiResponse<ActivitySummary>>(`/dashboard/activity${rangeQuery(range)}`, { signal })).data;
}
