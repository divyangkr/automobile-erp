import type { ApiListResponse, ApiResponse, BaseRecord, NewRecord, RecordChanges } from '@erp/shared-types';
import { apiDelete, apiGet, apiPatch, apiPost } from './client';

/** Standard calls for a CRUD resource. Returns the unwrapped `data`. */
export interface ResourceApi<T, TCreate, TUpdate> {
  list(signal?: AbortSignal): Promise<T[]>;
  get(id: string, signal?: AbortSignal): Promise<T>;
  create(input: TCreate): Promise<T>;
  update(id: string, changes: TUpdate): Promise<T>;
  remove(id: string): Promise<void>;
}

/**
 * Builds the client for one API resource, e.g. createResourceApi<Customer>('/crm/customers').
 * Every module uses this instead of writing its own fetch calls.
 */
export function createResourceApi<T extends BaseRecord, TCreate = NewRecord<T>, TUpdate = RecordChanges<T>>(
  basePath: string,
): ResourceApi<T, TCreate, TUpdate> {
  const itemPath = (id: string) => `${basePath}/${encodeURIComponent(id)}`;
  return {
    list: async (signal) => (await apiGet<ApiListResponse<T>>(basePath, { signal })).data,
    get: async (id, signal) => (await apiGet<ApiResponse<T>>(itemPath(id), { signal })).data,
    create: async (input) => (await apiPost<ApiResponse<T>>(basePath, input)).data,
    update: async (id, changes) => (await apiPatch<ApiResponse<T>>(itemPath(id), changes)).data,
    remove: (id) => apiDelete(itemPath(id)),
  };
}
