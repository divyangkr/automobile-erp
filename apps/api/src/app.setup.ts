import type { INestApplication } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { appConfig } from './config/configuration';

export const API_PREFIX = 'api';

/** Response headers for a JSON-only API. */
export const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};

/** Settings shared by the real server (main.ts) and the end-to-end tests. */
export function configureApp(app: INestApplication): ConfigType<typeof appConfig> {
  const config = app.get<ConfigType<typeof appConfig>>(appConfig.KEY);
  app.setGlobalPrefix(API_PREFIX);
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableCors({ origin: config.corsOrigins });
  // Basic hardening without extra packages: hide the framework and set simple security headers.
  const http = app.getHttpAdapter().getInstance() as {
    disable?: (setting: string) => void;
    use?: (handler: (req: unknown, res: { setHeader(n: string, v: string): void }, next: () => void) => void) => void;
  };
  http.disable?.('x-powered-by');
  http.use?.((_req, res, next) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
    next();
  });
  return config;
}
