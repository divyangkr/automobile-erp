import type { ApiErrorResponse } from '@erp/shared-types';
import { readToken } from '@/lib/auth/token-storage';
import { config } from '@/lib/config';

const DEFAULT_TIMEOUT_MS = 8000;
const STREAM_TYPE = 'application/x-ndjson';

/** Thrown for any failed API call: network failure, timeout or a non-2xx response. */
export class ApiError extends Error {
  constructor(
    message: string,
    /** HTTP status, or 0 when the request never got a response. */
    readonly status: number,
    readonly body?: ApiErrorResponse,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** Validation errors keyed by field name, e.g. { phone: 'Phone must be…' }. Empty if none. */
  get fieldErrors(): Record<string, string> {
    return Object.fromEntries((this.body?.details ?? []).map((detail) => [detail.field, detail.message]));
  }
}

function isApiErrorResponse(value: unknown): value is ApiErrorResponse {
  return typeof value === 'object' && value !== null && 'statusCode' in value && 'message' in value;
}

type UnauthorizedHandler = () => void;
let unauthorizedHandler: UnauthorizedHandler | undefined;

/** Called when a request that carried a token gets 401 (expired, revoked or deactivated). Set by AuthProvider. */
export function setUnauthorizedHandler(handler: UnauthorizedHandler | undefined): void {
  unauthorizedHandler = handler;
}

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

export interface RequestOptions {
  body?: unknown;
  signal?: AbortSignal;
  timeoutMs?: number;
  /** Receives each line of a streamed (NDJSON) response; asking for one is what this does. */
  onEvent?: (event: unknown) => void;
}

/**
 * The single place the web app talks to the API. Adds the base URL, the JSON
 * headers and the sign-in token, applies a timeout, and turns every failure
 * into an ApiError with a message that is safe to show to users.
 */
export async function apiRequest<T>(method: HttpMethod, path: string, options: RequestOptions = {}): Promise<T> {
  const url = `${config.apiBaseUrl}${path.startsWith('/') ? path : `/${path}`}`;
  const timeout = AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;

  const headers: Record<string, string> = { Accept: options.onEvent ? `${STREAM_TYPE}, application/json` : 'application/json' };
  const token = readToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: 'no-store',
      signal,
    });
  } catch (error) {
    throw connectionError(error);
  }

  if (response.status === 204) return undefined as T;
  if (options.onEvent && response.ok && response.body && response.headers.get('content-type')?.includes(STREAM_TYPE)) {
    await readLines(response.body, options.onEvent).catch((error: unknown) => {
      throw error instanceof ApiError ? error : connectionError(error);
    });
    return undefined as T;
  }

  const body: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    if (response.status === 401 && token) unauthorizedHandler?.();
    const apiBody = isApiErrorResponse(body) ? body : undefined;
    throw new ApiError(apiBody?.message ?? `Request failed with status ${response.status}`, response.status, apiBody);
  }
  return body as T;
}

/** A request that failed without a response, or part-way through one. An aborted request stays an AbortError. */
function connectionError(error: unknown): unknown {
  if (error instanceof DOMException && error.name === 'TimeoutError') return new ApiError('The server took too long to respond. Please try again.', 0);
  if (error instanceof DOMException && error.name === 'AbortError') return error;
  return new ApiError('Cannot reach the API. Check that it is running and try again.', 0);
}

async function readLines(body: ReadableStream<Uint8Array>, onEvent: (event: unknown) => void): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let rest = '';
  for (;;) {
    const { done, value } = await reader.read();
    rest += decoder.decode(value, { stream: !done });
    const lines = rest.split('\n');
    rest = lines.pop() ?? '';
    for (const line of lines) if (line) onEvent(JSON.parse(line));
    if (done) return;
  }
}

export function apiGet<T>(path: string, init?: { signal?: AbortSignal }): Promise<T> {
  return apiRequest<T>('GET', path, init);
}

export function apiPost<T>(path: string, body?: unknown, init?: Omit<RequestOptions, 'body'>): Promise<T> {
  return apiRequest<T>('POST', path, { ...init, body: body ?? {} });
}

export function apiPatch<T>(path: string, body: unknown, init?: { signal?: AbortSignal }): Promise<T> {
  return apiRequest<T>('PATCH', path, { ...init, body });
}

export function apiDelete(path: string, init?: { signal?: AbortSignal }): Promise<void> {
  return apiRequest<void>('DELETE', path, init);
}

/** "/crm/leads" + { status: 'new', search: '' } → "/crm/leads?status=new". Empty values are left out. */
export function withQuery(path: string, params: Record<string, string | undefined>): string {
  const entries = Object.entries(params).filter((entry): entry is [string, string] => Boolean(entry[1]));
  return entries.length === 0 ? path : `${path}?${new URLSearchParams(entries).toString()}`;
}

/** A user-friendly message for any error thrown while calling the API. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return 'Something went wrong. Please try again.';
}
