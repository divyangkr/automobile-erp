import type {
  ApiListResponse,
  ApiResponse,
  CompleteFollowUpRequest,
  CompleteFollowUpResponse,
  ConvertLeadResponse,
  CreateFollowUpRequest,
  CreateLeadRequest,
  CreateTestDriveRequest,
  CrmSummary,
  Customer,
  FollowUp,
  FollowUpStatus,
  FollowUpView,
  LeadSource,
  LeadStatus,
  LeadView,
  SalesExecutive,
  TestDrive,
  TestDriveStatus,
  TestDriveView,
  UpdateFollowUpRequest,
  UpdateLeadRequest,
  UpdateTestDriveRequest,
} from '@erp/shared-types';
import { apiDelete, apiGet, apiPatch, apiPost, withQuery } from './client';
import { createResourceApi } from './resource';

/** CRM endpoints (/api/crm/*). Filtering and business rules happen in the API. */

export const customersApi = createResourceApi<Customer>('/crm/customers');

export async function listCustomers(search: string, signal?: AbortSignal): Promise<Customer[]> {
  return (await apiGet<ApiListResponse<Customer>>(withQuery('/crm/customers', { search }), { signal })).data;
}

// ---------------------------------------------------------------- leads

export interface LeadFilters {
  search?: string;
  status?: LeadStatus | '';
  source?: LeadSource | '';
  /** An employee id, or "unassigned". */
  assignedToId?: string;
  customerId?: string;
}

export async function listLeads(filters: LeadFilters, signal?: AbortSignal): Promise<LeadView[]> {
  return (await apiGet<ApiListResponse<LeadView>>(withQuery('/crm/leads', { ...filters }), { signal })).data;
}

export async function getLead(id: string, signal?: AbortSignal): Promise<LeadView> {
  return (await apiGet<ApiResponse<LeadView>>(`/crm/leads/${encodeURIComponent(id)}`, { signal })).data;
}

export async function createLead(input: CreateLeadRequest): Promise<LeadView> {
  return (await apiPost<ApiResponse<LeadView>>('/crm/leads', input)).data;
}

export async function updateLead(id: string, changes: UpdateLeadRequest): Promise<LeadView> {
  return (await apiPatch<ApiResponse<LeadView>>(`/crm/leads/${encodeURIComponent(id)}`, changes)).data;
}

export function deleteLead(id: string): Promise<void> {
  return apiDelete(`/crm/leads/${encodeURIComponent(id)}`);
}

export async function convertLead(id: string): Promise<ConvertLeadResponse> {
  return (await apiPost<ApiResponse<ConvertLeadResponse>>(`/crm/leads/${encodeURIComponent(id)}/convert`)).data;
}

// ---------------------------------------------------------------- follow-ups

export interface FollowUpFilters {
  status?: FollowUpStatus;
  when?: 'overdue' | 'today' | 'upcoming';
  leadId?: string;
  customerId?: string;
}

export async function listFollowUps(filters: FollowUpFilters, signal?: AbortSignal): Promise<FollowUpView[]> {
  return (await apiGet<ApiListResponse<FollowUpView>>(withQuery('/crm/follow-ups', { ...filters }), { signal })).data;
}

export async function createFollowUp(input: CreateFollowUpRequest): Promise<FollowUp> {
  return (await apiPost<ApiResponse<FollowUp>>('/crm/follow-ups', input)).data;
}

export async function updateFollowUp(id: string, changes: UpdateFollowUpRequest): Promise<FollowUp> {
  return (await apiPatch<ApiResponse<FollowUp>>(`/crm/follow-ups/${encodeURIComponent(id)}`, changes)).data;
}

export async function completeFollowUp(id: string, input: CompleteFollowUpRequest): Promise<CompleteFollowUpResponse> {
  return (await apiPost<ApiResponse<CompleteFollowUpResponse>>(`/crm/follow-ups/${encodeURIComponent(id)}/complete`, input)).data;
}

// ---------------------------------------------------------------- test drives

export interface TestDriveFilters {
  status?: TestDriveStatus;
  leadId?: string;
  customerId?: string;
}

export async function listTestDrives(filters: TestDriveFilters, signal?: AbortSignal): Promise<TestDriveView[]> {
  return (await apiGet<ApiListResponse<TestDriveView>>(withQuery('/crm/test-drives', { ...filters }), { signal })).data;
}

export async function createTestDrive(input: CreateTestDriveRequest): Promise<TestDrive> {
  return (await apiPost<ApiResponse<TestDrive>>('/crm/test-drives', input)).data;
}

export async function updateTestDrive(id: string, changes: UpdateTestDriveRequest): Promise<TestDrive> {
  return (await apiPatch<ApiResponse<TestDrive>>(`/crm/test-drives/${encodeURIComponent(id)}`, changes)).data;
}

// ---------------------------------------------------------------- overview

export async function getCrmSummary(signal?: AbortSignal): Promise<CrmSummary> {
  return (await apiGet<ApiResponse<CrmSummary>>('/crm/summary', { signal })).data;
}

export async function listSalesExecutives(signal?: AbortSignal): Promise<SalesExecutive[]> {
  return (await apiGet<ApiListResponse<SalesExecutive>>('/crm/sales-executives', { signal })).data;
}
