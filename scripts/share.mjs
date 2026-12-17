// Shares the app on a temporary public link: `npm run share` (Ctrl+C to stop).
// Runs production builds on their own ports with a fresh copy of the seed data, so the development
// servers and their data are not touched. Only the web app is tunnelled; it passes /api on to the API.
import { execSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const API_PORT = 4200;
const WEB_PORT = 3200;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const apiDir = path.join(root, 'apps', 'api');
const webDir = path.join(root, 'apps', 'web');
const runtimeDir = path.join(root, 'mock-data', '.runtime-share');
const nextBin = path.join(root, 'node_modules', 'next', 'dist', 'bin', 'next');

const installed = 'C:/Program Files (x86)/cloudflared/cloudflared.exe';
const cloudflared = existsSync(installed) ? installed : 'cloudflared';

const webEnv = {
  ...process.env,
  NODE_ENV: 'production',
  NEXT_DIST_DIR: '.next-share',
  NEXT_PUBLIC_API_BASE_URL: '/api',
  API_PROXY_TARGET: `http://127.0.0.1:${API_PORT}`,
};

const children = [];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  process.exit(code);
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => stop());

function run(name, command, args, options) {
  const child = spawn(command, args, options);
  children.push(child);
  child.on('error', (error) => {
    console.error(`${name} could not start: ${error.message}`);
    stop(1);
  });
  child.on('exit', (code) => {
    if (!stopping) console.error(`${name} stopped (code ${code}).`);
    stop(1);
  });
  return child;
}

async function waitFor(url) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const ok = await fetch(url).then((res) => res.ok, () => false);
    if (ok) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  console.error(`No answer from ${url}`);
  stop(1);
}

console.log('Building (about a minute)…');
rmSync(runtimeDir, { recursive: true, force: true });
execSync('npm run build:types && npm run build --workspace @erp/api', { cwd: root, stdio: 'inherit' });
// Next points this generated file at the folder it last built; put it back for the development server.
const nextEnvFile = path.join(webDir, 'next-env.d.ts');
const nextEnv = existsSync(nextEnvFile) ? readFileSync(nextEnvFile) : undefined;
try {
  execSync(`"${process.execPath}" "${nextBin}" build`, { cwd: webDir, env: webEnv, stdio: 'inherit' });
} finally {
  if (nextEnv) writeFileSync(nextEnvFile, nextEnv);
}

run('API', process.execPath, [path.join(apiDir, 'dist', 'main.js')], {
  cwd: apiDir,
  env: {
    ...process.env,
    NODE_ENV: 'production',
    PORT: String(API_PORT),
    CORS_ORIGIN: `http://localhost:${WEB_PORT}`,
    MOCK_DATA_RUNTIME_DIR: runtimeDir,
    // New on every run, so sign-ins cannot be forged with the development secret.
    AUTH_TOKEN_SECRET: randomBytes(32).toString('hex'),
    AUTH_DEMO_LOGIN: 'true',
  },
  stdio: ['ignore', 'ignore', 'inherit'],
});
await waitFor(`http://127.0.0.1:${API_PORT}/api/health`);
run('Web app', process.execPath, [nextBin, 'start', '--port', String(WEB_PORT), '--hostname', '127.0.0.1'], {
  cwd: webDir,
  env: webEnv,
  stdio: ['ignore', 'ignore', 'inherit'],
});
await waitFor(`http://127.0.0.1:${WEB_PORT}/api/health`);

const tunnel = run('Tunnel', cloudflared, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${WEB_PORT}`], {
  stdio: ['ignore', 'ignore', 'pipe'],
});
let log = '';
let link;
tunnel.stderr.on('data', (chunk) => {
  log = (log + chunk).slice(-20000);
  link ??= log.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/)?.[0];
  if (link && log.includes('Registered tunnel connection')) {
    console.log(`\nPublic link: ${link}\nAnyone with it can sign in as a sample user. Press Ctrl+C to stop sharing.\n`);
    log = '';
    tunnel.stderr.removeAllListeners('data');
    tunnel.stderr.resume();
  }
});
setTimeout(() => {
  if (log) console.error(`The tunnel is not connected yet. Its output so far:\n${log}`);
}, 45000).unref();
