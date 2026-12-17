import type { ApiListResponse, ApiResponse } from '@erp/shared-types';

/** Wraps a single record: `{ data }`. */
export function ok<T>(data: T): ApiResponse<T> {
  return { data };
}

/** Wraps a collection: `{ data, meta: { total } }`. */
export function list<T>(items: T[]): ApiListResponse<T> {
  return { data: items, meta: { total: items.length } };
}
