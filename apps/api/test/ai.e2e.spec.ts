import 'reflect-metadata';
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { AgentSummary, AiStatus, ApiErrorResponse, ApiListResponse, ApiResponse, ConversationDetail, ConversationSummary, ConversationTurn, LoginResponse } from '@erp/shared-types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { makeTempDir, SEED_DIR } from './helpers';

/**
 * AI routes through the real app, without a key (no network, nothing billed): administrators only, validation,
 * and 503 while AI is not set up. The rest of the API works without a key.
 */
describe('AI routes (end to end, no key)', () => {
  let app: INestApplication;
  let baseUrl = '';
  let cleanup: () => Promise<void>;
  let savedKey: string | undefined;
  const tokens = { admin: '', sales: '', accounts: '' };

  async function call<T>(method: string, path: string, token?: string, body?: unknown) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, body: (text ? JSON.parse(text) : undefined) as T };
  }

  before(async () => {
    const temp = await makeTempDir();
    cleanup = temp.cleanup;
    savedKey = process.env.OPENAI_API_KEY;
    process.env.OPENAI_API_KEY = ''; // empty wins over .env, so nothing is ever billed
    process.env.NODE_ENV = 'test';
    process.env.MOCK_DATA_DIR = SEED_DIR;
    process.env.MOCK_DATA_RUNTIME_DIR = temp.dir;
    app = await NestFactory.create(AppModule, { logger: false });
    configureApp(app);
    await app.listen(0);
    baseUrl = `${(await app.getUrl()).replace('[::1]', 'localhost')}/api`;
    for (const [who, email] of [['admin', 'admin@demomotors.in'], ['sales', 'priya.sharma@demomotors.in'], ['accounts', 'sneha.iyer@demomotors.in']] as const) {
      const res = await call<ApiResponse<LoginResponse>>('POST', '/auth/login', undefined, { email, password: 'Demo@123' });
      tokens[who] = res.body.data.token;
    }
  });

  after(async () => {
    await app?.close();
    await cleanup?.();
    if (savedKey !== undefined) process.env.OPENAI_API_KEY = savedKey;
  });

  it('needs sign-in and the ai:write permission', async () => {
    assert.equal((await call('POST', '/ai/test-agent', undefined, { message: 'Hi' })).status, 401);
    assert.equal((await call('POST', '/ai/test-agent', tokens.sales, { message: 'Hi' })).status, 403);
    assert.equal((await call('GET', '/ai/status', tokens.sales)).status, 403);
  });

  it('reports that AI is not set up, without any key', async () => {
    const res = await call<ApiResponse<AiStatus>>('GET', '/ai/status', tokens.admin);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data, { provider: 'openai', models: { small: 'gpt-6-luna', medium: 'gpt-6.1-terra' }, configured: false });
  });

  it('validates the message before anything else', async () => {
    const empty = await call<ApiErrorResponse>('POST', '/ai/test-agent', tokens.admin, { message: '' });
    assert.equal(empty.status, 400);
    assert.equal(empty.body.details?.[0]?.field, 'message');
    assert.equal((await call('POST', '/ai/test-agent', tokens.admin, { message: 'x'.repeat(4001) })).status, 400);
    assert.equal((await call('POST', '/ai/test-agent', tokens.admin, {})).status, 400);
  });

  it('answers 503 with a clear message while OPENAI_API_KEY is missing', async () => {
    const res = await call<ApiErrorResponse>('POST', '/ai/test-agent', tokens.admin, { message: 'Hello' });
    assert.equal(res.status, 503);
    assert.match(res.body.message, /OPENAI_API_KEY/);
  });

  it('lists only the agents each role may use, with the actions open to that user', async () => {
    const agents = async (token: string) => (await call<ApiListResponse<AgentSummary>>('GET', '/ai/agents', token)).body.data;
    assert.deepEqual((await agents(tokens.admin)).map((a) => a.id), ['sales', 'customer-engagement', 'finance', 'management']);
    assert.deepEqual((await agents(tokens.sales)).map((a) => a.id), ['sales', 'customer-engagement']);
    const finance = (await agents(tokens.accounts)).find((a) => a.id === 'finance');
    assert.deepEqual(finance?.actions.map((a) => a.name), ['find_invoice', 'outstanding_summary', 'finance_report', 'record_payment']);
    assert.equal((await call('GET', '/ai/agents')).status, 401);
  });

  it('chat: validates, then refuses agents the user may not use, before needing a key', async () => {
    assert.equal((await call('POST', '/ai/chat', tokens.sales, { message: '' })).status, 400);
    assert.equal((await call('POST', '/ai/chat', tokens.sales, { message: 'Hi', agentId: 'x'.repeat(41) })).status, 400);
    assert.equal((await call('POST', '/ai/chat', tokens.sales, { message: 'Hi', extra: 1 })).status, 400);
    assert.equal((await call('POST', '/ai/chat', tokens.sales, { message: 'Report', agentId: 'management' })).status, 403);
    assert.equal((await call('POST', '/ai/chat', tokens.sales, { message: 'Hi', agentId: 'nobody' })).status, 404);
    // Allowed, but no key on this server.
    const res = await call<ApiErrorResponse>('POST', '/ai/chat', tokens.sales, { message: 'Prepare a quotation' });
    assert.equal(res.status, 503);
  });

  it('conversations: create, read, list and end, each user seeing only their own', async () => {
    assert.equal((await call('POST', '/ai/conversations', undefined, { agentId: 'sales' })).status, 401);
    const created = await call<ApiResponse<ConversationTurn>>('POST', '/ai/conversations', tokens.sales, { agentId: 'sales', customerId: 'CUS-0001' });
    assert.equal(created.status, 201);
    const id = created.body.data.conversation.id;
    assert.match(id, /^CNV-[0-9a-f-]{36}$/);
    assert.equal(created.body.data.conversation.customerId, 'CUS-0001');

    const detail = await call<ApiResponse<ConversationDetail>>('GET', `/ai/conversations/${id}`, tokens.sales);
    assert.equal(detail.status, 200);
    assert.deepEqual(detail.body.data.messages, []);
    const listed = await call<ApiListResponse<ConversationSummary>>('GET', '/ai/conversations', tokens.sales);
    assert.deepEqual(listed.body.data.map((c) => c.id), [id]);

    // Someone else's conversation is not found; a malformed ID is rejected.
    assert.equal((await call('GET', `/ai/conversations/${id}`, tokens.admin)).status, 404);
    assert.equal((await call('POST', `/ai/conversations/${id}/messages`, tokens.accounts, { message: 'Hi' })).status, 404);
    assert.deepEqual((await call<ApiListResponse<ConversationSummary>>('GET', '/ai/conversations', tokens.accounts)).body.data, []);
    assert.equal((await call('GET', '/ai/conversations/CNV-0001', tokens.sales)).status, 400);

    // Validation and permissions before the key is needed; without a key nothing is stored.
    assert.equal((await call('POST', '/ai/conversations', tokens.sales, {})).status, 400);
    assert.equal((await call('POST', '/ai/conversations', tokens.sales, { agentId: 'finance' })).status, 403);
    assert.equal((await call('POST', '/ai/conversations', tokens.accounts, { agentId: 'finance', leadId: 'LEAD-0001' })).status, 403);
    assert.equal((await call('POST', `/ai/conversations/${id}/messages`, tokens.sales, { message: '' })).status, 400);
    assert.equal((await call('POST', `/ai/conversations/${id}/messages`, tokens.sales, { message: 'Hello' })).status, 503);
    assert.equal((await call('POST', '/ai/conversations', tokens.sales, { message: 'Hello' })).status, 503);
    assert.equal((await call<ApiResponse<ConversationDetail>>('GET', `/ai/conversations/${id}`, tokens.sales)).body.data.messages.length, 0);
    assert.equal((await call<ApiListResponse<ConversationSummary>>('GET', '/ai/conversations', tokens.sales)).body.data.length, 1);

    const ended = await call<ApiResponse<ConversationSummary>>('POST', `/ai/conversations/${id}/end`, tokens.sales);
    assert.equal(ended.status, 200);
    assert.equal(ended.body.data.status, 'ended');
    assert.equal((await call('POST', `/ai/conversations/${id}/messages`, tokens.sales, { message: 'Hello' })).status, 409);
  });

  it('leaves the rest of the API working', async () => {
    assert.equal((await call('GET', '/health')).status, 200);
    assert.equal((await call('GET', '/crm/customers', tokens.admin)).status, 200);
  });
});
