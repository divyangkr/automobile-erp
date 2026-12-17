// Gives Twilio a public https address for the WhatsApp webhooks while developing: npm run whatsapp:tunnel
// Only the two webhook addresses get through; the rest of the API stays on this computer. Needs cloudflared.
// The address changes every time, so set it again in apps/api/.env and in Twilio. "--local" skips the tunnel.
import { spawn } from 'node:child_process';
import { createServer, request } from 'node:http';

const API_PORT = Number(process.env.API_PORT ?? 4000);
const GATE_PORT = Number(process.env.GATE_PORT ?? 4001);
const WEBHOOK = '/api/whatsapp/webhook';
const ALLOWED = new Set([WEBHOOK, `${WEBHOOK}/status`]);

const gate = createServer((req, res) => {
  if (req.method !== 'POST' || !ALLOWED.has(req.url)) {
    res.writeHead(404).end();
    return;
  }
  const forward = request({ host: '127.0.0.1', port: API_PORT, path: req.url, method: 'POST', headers: req.headers }, (answer) => {
    res.writeHead(answer.statusCode ?? 502, answer.headers);
    answer.pipe(res);
  });
  forward.on('error', () => {
    console.log('A message arrived but the API is not running.');
    if (!res.headersSent) res.writeHead(502);
    res.end();
  });
  req.pipe(forward);
});
gate.on('error', (error) => {
  console.error(`Could not start on port ${GATE_PORT}: ${error.message}`);
  process.exit(1);
});

gate.listen(GATE_PORT, '127.0.0.1', () => {
  if (process.argv.includes('--local')) {
    console.log(`Listening on http://127.0.0.1:${GATE_PORT} (no tunnel)`);
    return;
  }
  console.log('Opening the tunnel…');
  const tunnel = spawn('cloudflared', ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${GATE_PORT}`], { stdio: ['ignore', 'ignore', 'pipe'] });
  let shown = false;
  let log = '';
  tunnel.stderr.on('data', (chunk) => {
    if (shown) return;
    log += chunk;
    const url = /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/.exec(log)?.[0];
    if (!url) return;
    shown = true;
    console.log(`\nYour webhook address (use exactly this in both places):\n\n  ${url}${WEBHOOK}\n`);
    console.log('1. apps/api/.env: TWILIO_WEBHOOK_URL=<that address>, then restart the API');
    console.log('2. Twilio sandbox settings: "When a message comes in", method POST');
    console.log('\nKeep this window open. Ctrl+C closes the tunnel.');
  });
  tunnel.on('error', () => {
    console.error('cloudflared is not installed, or not on the PATH.');
    process.exit(1);
  });
  tunnel.on('exit', (code) => {
    if (!shown) console.error(log);
    console.log('The tunnel has closed.');
    process.exit(code ?? 0);
  });
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => tunnel.kill());
});
