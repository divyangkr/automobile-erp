/** One invalid field in a request body. `field` is the property name, e.g. "phone". */
export interface FieldError {
  field: string;
  message: string;
}

/**
 * Shape of every error body returned by the API.
 * Produced by the API's global exception filter; consumed by the web API client.
 */
export interface ApiErrorResponse {
  statusCode: number;
  error: string;
  /** Human-readable summary, safe to show to users. */
  message: string;
  /** Present on validation errors (400): one entry per invalid field. */
  details?: FieldError[];
  path: string;
  timestamp: string;
}

/** Success body for a single record: `GET /:id`, `POST`, `PATCH`. */
export interface ApiResponse<T> {
  data: T;
}

/** Success body for a collection: `GET /`. */
export interface ApiListResponse<T> {
  data: T[];
  meta: {
    total: number;
  };
}
