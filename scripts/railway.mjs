// Railway: one service serves the pages and passes /api on to the API, both on the same machine.
//   node scripts/railway.mjs build   (Railway's build step)
//   node scripts/railway.mjs start   (Railway's start command)
// Settings come from Railway's Variables tab; see docs/deployment.md.
import { execSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The API listens only inside the machine; set INTERNAL_API_PORT for both build and start to change it.
const API_PORT = Number(process.env.INTERNAL_API_PORT || 4000);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const apiDir = path.join(root, 'apps', 'api');
const webDir = path.join(root, 'apps', 'web');
const nextBin = path.join(root, 'node_modules', 'next', 'dist', 'bin', 'next');

// The browser calls /api on the same address; Next passes it to the API (rewrites are fixed at build time).
const webEnv = { ...process.env, NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: '/api', API_PROXY_TARGET: `http://127.0.0.1:${API_PORT}` };

const mode = process.argv[2];
if (mode === 'build') {
  execSync('npm run build:types && npm run build --workspace @erp/api', { cwd: root, stdio: 'inherit' });
  execSync(`"${process.execPath}" "${nextBin}" build`, { cwd: webDir, env: webEnv, stdio: 'inherit' });
} else if (mode === 'start') {
  start();
} else {
  console.error('Use: node scripts/railway.mjs build | start');
  process.exit(1);
}

function start() {
  const children = [];
  const stop = (code) => {
    for (const child of children) child.kill();
    process.exit(code);
  };
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => stop(0));
  const run = (name, args, options) => {
    const child = spawn(process.execPath, args, { stdio: 'inherit', ...options });
    children.push(child);
    // If either stops, stop both: Railway then restarts the service.
    child.on('exit', (code) => {
      console.error(`${name} stopped (code ${code}).`);
      stop(1);
    });
  };

  const secret = process.env.AUTH_TOKEN_SECRET?.trim();
  if (!secret) console.warn('AUTH_TOKEN_SECRET is not set: using a random one, so everyone is signed out on each restart.');
  run('API', [path.join(apiDir, 'dist', 'main.js')], {
    cwd: apiDir,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(API_PORT),
      AUTH_TOKEN_SECRET: secret || randomBytes(32).toString('hex'),
      AUTH_DEMO_LOGIN: process.env.AUTH_DEMO_LOGIN ?? 'true',
      // A Railway volume mounted at /data keeps changes across deploys; without one they reset on each deploy.
      MOCK_DATA_RUNTIME_DIR: process.env.MOCK_DATA_RUNTIME_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || path.join(root, 'mock-data', '.runtime'),
    },
  });
  run('Web app', [nextBin, 'start', '--hostname', '0.0.0.0', '--port', process.env.PORT || '3000'], { cwd: webDir, env: webEnv });
}
