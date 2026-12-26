import type { ApiListResponse, ApiResponse, CreateFounderNoteRequest, FounderNote, FounderNoteSearchResult, UpdateFounderNoteRequest } from '@erp/shared-types';
import { apiDelete, apiGet, apiPatch, apiPost } from './client';

/** What the founder teaches the WhatsApp assistant (/api/ai/founder-notes). Administrators only. */

export async function listFounderNotes(signal?: AbortSignal): Promise<FounderNote[]> {
  return (await apiGet<ApiListResponse<FounderNote>>('/ai/founder-notes', { signal })).data;
}

export async function createFounderNote(body: CreateFounderNoteRequest): Promise<FounderNote> {
  return (await apiPost<ApiResponse<FounderNote>>('/ai/founder-notes', body)).data;
}

export async function updateFounderNote(id: string, body: UpdateFounderNoteRequest): Promise<FounderNote> {
  return (await apiPatch<ApiResponse<FounderNote>>(`/ai/founder-notes/${encodeURIComponent(id)}`, body)).data;
}

export async function deleteFounderNote(id: string): Promise<void> {
  await apiDelete(`/ai/founder-notes/${encodeURIComponent(id)}`);
}

/** Which notes a customer's message would bring in. */
export async function searchFounderNotes(text: string): Promise<FounderNoteSearchResult> {
  return (await apiPost<ApiResponse<FounderNoteSearchResult>>('/ai/founder-notes/search', { text })).data;
}
