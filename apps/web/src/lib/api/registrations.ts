import type {
  AddRemarkRequest,
  AllotNumberRequest,
  ApiListResponse,
  ApiResponse,
  CreateRegistrationRequest,
  CustomerUpdateKind,
  RecordRcRequest,
  RegistrationCandidate,
  RegistrationDecisionRequest,
  RegistrationDetail,
  RegistrationDocument,
  RegistrationIntegrationStatus,
  RegistrationStage,
  RegistrationView,
  SubmitRegistrationRequest,
  UpdateRegistrationRequest,
} from '@erp/shared-types';
import { apiDelete, apiGet, apiPatch, apiPost, withQuery } from './client';

/** Vehicle registration (RTO): /api/registrations. */

export interface RegistrationFilters {
  search?: string;
  stage?: RegistrationStage;
  bookingId?: string;
  stuck?: 'true';
}

const path = (id: string) => `/registrations/${encodeURIComponent(id)}`;

export async function listRegistrations(filters: RegistrationFilters = {}, signal?: AbortSignal): Promise<RegistrationView[]> {
  return (await apiGet<ApiListResponse<RegistrationView>>(withQuery('/registrations', { ...filters }), { signal })).data;
}

export async function listRegistrationCandidates(signal?: AbortSignal): Promise<RegistrationCandidate[]> {
  return (await apiGet<ApiListResponse<RegistrationCandidate>>('/registrations/candidates', { signal })).data;
}

export async function getRegistrationIntegration(signal?: AbortSignal): Promise<RegistrationIntegrationStatus> {
  return (await apiGet<ApiResponse<RegistrationIntegrationStatus>>('/registrations/integration', { signal })).data;
}

export async function getRegistration(id: string, signal?: AbortSignal): Promise<RegistrationDetail> {
  return (await apiGet<ApiResponse<RegistrationDetail>>(path(id), { signal })).data;
}

export async function createRegistration(input: CreateRegistrationRequest): Promise<RegistrationDetail> {
  return (await apiPost<ApiResponse<RegistrationDetail>>('/registrations', input)).data;
}

/** Sending null clears an optional field. */
export type RegistrationChanges = { [K in keyof UpdateRegistrationRequest]?: UpdateRegistrationRequest[K] | null };

export async function updateRegistration(id: string, changes: RegistrationChanges): Promise<RegistrationDetail> {
  return (await apiPatch<ApiResponse<RegistrationDetail>>(path(id), changes)).data;
}

export async function setChecklistItem(id: string, key: RegistrationDocument, done: boolean): Promise<RegistrationDetail> {
  return (await apiPatch<ApiResponse<RegistrationDetail>>(`${path(id)}/checklist/${key}`, { done })).data;
}

export async function submitRegistration(id: string, input: SubmitRegistrationRequest): Promise<RegistrationDetail> {
  return (await apiPost<ApiResponse<RegistrationDetail>>(`${path(id)}/submit`, input)).data;
}

export async function recordDecision(id: string, input: RegistrationDecisionRequest): Promise<RegistrationDetail> {
  return (await apiPost<ApiResponse<RegistrationDetail>>(`${path(id)}/decision`, input)).data;
}

export async function addRemark(id: string, input: AddRemarkRequest): Promise<RegistrationDetail> {
  return (await apiPost<ApiResponse<RegistrationDetail>>(`${path(id)}/remarks`, input)).data;
}

export async function resolveRemark(id: string, remarkId: number, resolvedOn: string): Promise<RegistrationDetail> {
  return (await apiPost<ApiResponse<RegistrationDetail>>(`${path(id)}/remarks/${remarkId}/resolve`, { resolvedOn })).data;
}

export async function allotNumber(id: string, input: AllotNumberRequest): Promise<RegistrationDetail> {
  return (await apiPost<ApiResponse<RegistrationDetail>>(`${path(id)}/number`, input)).data;
}

export async function recordRc(id: string, input: RecordRcRequest): Promise<RegistrationDetail> {
  return (await apiPost<ApiResponse<RegistrationDetail>>(`${path(id)}/rc`, input)).data;
}

export async function recordCustomerUpdate(id: string, kind: CustomerUpdateKind): Promise<RegistrationDetail> {
  return (await apiPost<ApiResponse<RegistrationDetail>>(`${path(id)}/customer-updates`, { kind })).data;
}

export function deleteRegistration(id: string): Promise<void> {
  return apiDelete(path(id));
}
