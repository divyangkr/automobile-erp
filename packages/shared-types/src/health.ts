export type HealthStatus = 'ok' | 'degraded' | 'down';

/** Response body of `GET /api/health`. */
export interface HealthCheckResponse {
  status: HealthStatus;
  service: string;
  version: string;
  environment: string;
  /** Seconds since the API process started. */
  uptimeSeconds: number;
  /** ISO 8601 timestamp of when the check ran. */
  timestamp: string;
}
