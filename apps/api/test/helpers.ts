import type { ConfigType } from '@nestjs/config';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { appConfig } from '../src/config/configuration';

/** The repository's mock-data folder (tests run from apps/api/dist-test/test). */
export const SEED_DIR = path.resolve(__dirname, '../../../../mock-data');

export async function makeTempDir(): Promise<{ dir: string; cleanup: () => Promise<void> }> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'erp-test-'));
  return { dir, cleanup: () => rm(dir, { recursive: true, force: true }) };
}

/** A config object for constructing services directly in unit tests. */
export function testConfig(overrides: { seedDir?: string; runtimeDir: string }): ConfigType<typeof appConfig> {
  return {
    nodeEnv: 'test',
    port: 0,
    corsOrigins: [],
    data: { seedDir: overrides.seedDir ?? SEED_DIR, runtimeDir: overrides.runtimeDir },
    auth: { tokenSecret: 'test-secret-at-least-16-chars', tokenTtlSeconds: 3600, demoLogin: true },
  };
}
