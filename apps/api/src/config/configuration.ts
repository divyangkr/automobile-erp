import { registerAs } from '@nestjs/config';
import path from 'node:path';

export interface AppConfig {
  nodeEnv: string;
  port: number;
  corsOrigins: string[];
  data: {
    /** Folder with the committed seed JSON files. */
    seedDir: string;
    /** Folder the API reads and writes at runtime. Created from the seed files on first use. */
    runtimeDir: string;
    /** PostgreSQL connection string. When set, records are kept in PostgreSQL instead of the runtime folder. */
    databaseUrl?: string;
    /** Connections kept open to PostgreSQL. */
    databasePoolSize?: number;
  };
  auth: {
    tokenSecret: string;
    tokenTtlSeconds: number;
    /** Allow one-click sign-in as a sample user (POST /auth/demo-login). */
    demoLogin: boolean;
  };
}

const DEFAULT_PORT = 4000;
const DEFAULT_CORS_ORIGIN = 'http://localhost:3000';
const DEFAULT_TOKEN_TTL_HOURS = 8;
/** Development-only fallback. Production must set AUTH_TOKEN_SECRET. */
const DEV_TOKEN_SECRET = 'dev-only-insecure-secret-change-me';

function parsePort(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') return DEFAULT_PORT;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT "${raw}": expected an integer between 1 and 65535`);
  }
  return port;
}

function parseBoolean(name: string, raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = raw.trim().toLowerCase();
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new Error(`Invalid ${name} "${raw}": expected true or false`);
}

function parseTtlHours(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') return DEFAULT_TOKEN_TTL_HOURS * 3600;
  const hours = Number(raw);
  if (!Number.isFinite(hours) || hours <= 0 || hours > 24 * 30) {
    throw new Error(`Invalid AUTH_TOKEN_TTL_HOURS "${raw}": expected a number of hours between 0 and 720`);
  }
  return Math.round(hours * 3600);
}

function parseSecret(raw: string | undefined, nodeEnv: string): string {
  const secret = raw?.trim();
  if (secret) {
    if (secret.length < 16) throw new Error('AUTH_TOKEN_SECRET must be at least 16 characters');
    return secret;
  }
  if (nodeEnv === 'production') throw new Error('AUTH_TOKEN_SECRET is required when NODE_ENV=production');
  return DEV_TOKEN_SECRET;
}

function parsePoolSize(raw: string | undefined): number {
  if (!raw?.trim()) return 10;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 50) throw new Error(`Invalid DATABASE_POOL_SIZE "${raw}": expected 1 to 50`);
  return n;
}

/** Reads and validates environment variables once at startup. Relative paths resolve from the API folder. */
export function loadConfig(): AppConfig {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const seedDir = path.resolve(process.env.MOCK_DATA_DIR?.trim() || '../../mock-data');
  const runtimeDir = path.resolve(process.env.MOCK_DATA_RUNTIME_DIR?.trim() || path.join(seedDir, '.runtime'));

  return {
    nodeEnv,
    port: parsePort(process.env.PORT),
    corsOrigins: (process.env.CORS_ORIGIN ?? DEFAULT_CORS_ORIGIN)
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    data: { seedDir, runtimeDir, databaseUrl: process.env.DATABASE_URL?.trim() || undefined, databasePoolSize: parsePoolSize(process.env.DATABASE_POOL_SIZE) },
    auth: {
      tokenSecret: parseSecret(process.env.AUTH_TOKEN_SECRET, nodeEnv),
      tokenTtlSeconds: parseTtlHours(process.env.AUTH_TOKEN_TTL_HOURS),
      demoLogin: parseBoolean('AUTH_DEMO_LOGIN', process.env.AUTH_DEMO_LOGIN, nodeEnv !== 'production'),
    },
  };
}

/** Key under which the typed config is registered with @nestjs/config. */
export const APP_CONFIG = 'app';

/** Typed config namespace; inject with `@Inject(appConfig.KEY) cfg: ConfigType<typeof appConfig>`. */
export const appConfig = registerAs(APP_CONFIG, loadConfig);
