import 'reflect-metadata';
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { ApiResponse, LoginResponse } from '@erp/shared-types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { makeTempDir, SEED_DIR } from './helpers';
import { integrityProblems, loadDataSet } from './integrity';
import { routes } from './routes';

/**
 * Malformed input on every route: wrong JSON types, arrays for objects, nested junk, odd query strings and ids.
 * The API must answer with a 4xx error (never a 500), and the data must stay consistent.
 */
describe('Malformed requests on every route (end to end)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let dataDir: string;
  let cleanup: () => Promise<void>;
  let token = '';

  async function send(method: string, path: string, rawBody?: string) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, ...(rawBody === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: rawBody,
    });
    return response.status;
  }

  before(async () => {
    const temp = await makeTempDir();
    cleanup = temp.cleanup;
    dataDir = temp.dir;
    process.env.NODE_ENV = 'test';
    process.env.MOCK_DATA_DIR = SEED_DIR;
    process.env.MOCK_DATA_RUNTIME_DIR = temp.dir;
    app = await NestFactory.create(AppModule, { logger: false });
    configureApp(app);
    await app.listen(0);
    baseUrl = `${(await app.getUrl()).replace('[::1]', 'localhost')}/api`;
    const login = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@demomotors.in', password: 'Demo@123' }),
    });
    token = ((await login.json()) as ApiResponse<LoginResponse>).data.token;
  });

  after(async () => {
    await app?.close();
    await cleanup?.();
  });

  const junk = { nested: { deep: [1, { x: null }] } };
  const FIELDS = [
    'id', 'status', 'amount', 'date', 'from', 'to', 'search', 'reason', 'entries', 'employeeId', 'vehicleId', 'bookingId', 'invoiceId',
    'customerId', 'leadId', 'variantId', 'departmentId', 'role', 'email', 'password', 'phone', 'fullName', 'name', 'colours', 'result',
    'receivedOn', 'inspectedOn', 'deliveredOn', 'mode', 'outcome', 'scheduledOn', 'scheduledTime', 'exShowroomPrice', 'active',
  ];
  const BODIES = [
    '[]', '"text"', 'null', '42', '{', '{}', '{"__proto__":{"admin":true}}', '{"constructor":{"prototype":{"x":1}}}',
    JSON.stringify(Object.fromEntries(FIELDS.map((f) => [f, junk]))),
    JSON.stringify(Object.fromEntries(FIELDS.map((f) => [f, ['a', 'b']]))),
    JSON.stringify(Object.fromEntries(FIELDS.map((f) => [f, 1e308]))),
    JSON.stringify({ date: '2026-02-30', entries: [null, 1, 'x', { employeeId: {}, status: [] }] }),
  ];
  const QUERIES = ['?status=a&status=b', '?from=2026-13-45&to=x', '?search[$ne]=1', '?search=%00%ff', '?unknown=1', '?employeeId[]=EMP-0001'];
  const IDS = ['X', 'EMP-0001', '..%2F..%2Fusers', '%E0%A4%A'];

  it('no route answers 500, whatever it is sent', async () => {
    const failures: string[] = [];
    for (const { route } of routes()) {
      const [method, pattern] = route.split(' ');
      if (route === 'POST /auth/logout') continue; // would end the session used here
      for (const id of IDS) {
        const path = pattern.replace(/:[A-Za-z]+/g, id);
        const attempts: [string, string | undefined][] =
          method === 'GET' || method === 'DELETE' ? QUERIES.map((q) => [path + q, undefined]) : BODIES.map((b) => [path, b]);
        for (const [url, body] of attempts) {
          const status = await send(method, url, body);
          if (status >= 500) failures.push(`${method} ${url} ${body ?? ''} → ${status}`);
        }
        if (!pattern.includes(':')) break;
      }
    }
    assert.deepEqual(failures, []);
  });

  it('the data is still consistent', async () => {
    assert.deepEqual(integrityProblems(await loadDataSet(dataDir, SEED_DIR)), []);
  });
});
