// Builds the API and starts it for the browser tests with a fresh copy of the seed data (e2e/.runtime).
import { execSync, spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtimeDir = path.join(root, 'e2e', '.runtime');

rmSync(runtimeDir, { recursive: true, force: true });
execSync('npm run build:types && npm run build --workspace @erp/api', { cwd: root, stdio: 'inherit' });

const api = spawn(process.execPath, [path.join(root, 'apps', 'api', 'dist', 'main.js')], {
  cwd: path.join(root, 'apps', 'api'),
  // Empty keys win over apps/api/.env, so browser tests never make billed AI calls.
  env: { ...process.env, MOCK_DATA_RUNTIME_DIR: runtimeDir, OPENAI_API_KEY: '', ANTHROPIC_API_KEY: '' },
  stdio: 'inherit',
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => api.kill());
api.on('exit', (code) => process.exit(code ?? 0));
