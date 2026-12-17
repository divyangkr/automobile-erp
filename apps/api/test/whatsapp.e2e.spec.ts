import 'reflect-metadata';
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { ApiListResponse, ApiResponse, LoginResponse, WhatsAppConversationDetail, WhatsAppConversationSummary, WhatsAppStatus } from '@erp/shared-types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { twilioSignature } from '../src/modules/whatsapp/twilio.signature';
import { NOTICES } from '../src/modules/whatsapp/whatsapp.messages';
import { WhatsAppService } from '../src/modules/whatsapp/whatsapp.service';
import { integrityProblems, loadDataSet } from './integrity';
import { makeTempDir, SEED_DIR } from './helpers';

/**
 * WhatsApp through the real app: Twilio's webhooks (signed with a test token) and its REST API (answered inside this
 * test, never reached). No AI key, so the agent cannot answer and conversations go to staff: the AI path itself is
 * covered in whatsapp.spec.ts.
 */
describe('WhatsApp routes (end to end, fake Twilio, no AI key)', () => {
  const TOKEN = 'e2e-twilio-token';
  const WEBHOOK = 'https://erp.example.test/api/whatsapp/webhook';
  const SANDBOX = '+14155238886';
  const env = {
    TWILIO_ACCOUNT_SID: 'AC' + '0'.repeat(32),
    TWILIO_AUTH_TOKEN: TOKEN,
    TWILIO_WHATSAPP_NUMBER: SANDBOX,
    TWILIO_WEBHOOK_URL: WEBHOOK,
  };
  let app: INestApplication;
  let baseUrl = '';
  let dataDir = '';
  let cleanup: () => Promise<void>;
  const saved: Record<string, string | undefined> = {};
  const realFetch = globalThis.fetch;
  const twilioCalls: URLSearchParams[] = [];
  const tokens = { admin: '', sales: '', inventory: '' };

  async function call<T>(method: string, path: string, token?: string, body?: unknown) {
    const response = await realFetch(`${baseUrl}${path}`, {
      method,
      headers: { Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, type: response.headers.get('content-type') ?? '', text, body: (text.startsWith('{') ? JSON.parse(text) : undefined) as T };
  }

  /** Posts a form as Twilio does, signed for `url` unless a signature is given. */
  async function twilio(path: '' | '/status', params: Record<string, string>, signature?: string) {
    const response = await realFetch(`${baseUrl}/whatsapp/webhook${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Twilio-Signature': signature ?? twilioSignature(TOKEN, WEBHOOK + path, params) },
      body: new URLSearchParams(params).toString(),
    });
    return { status: response.status, type: response.headers.get('content-type') ?? '', text: await response.text() };
  }

  before(async () => {
    for (const key of [...Object.keys(env), 'OPENAI_API_KEY']) saved[key] = process.env[key];
    Object.assign(process.env, env);
    process.env.OPENAI_API_KEY = ''; // empty wins over .env, so nothing is ever billed
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).startsWith('https://api.twilio.com/')) {
        twilioCalls.push(new URLSearchParams(String(init?.body)));
        return new Response(JSON.stringify({ sid: `SM${String(twilioCalls.length).padStart(32, 'a')}`, status: 'queued' }), { status: 201 });
      }
      return realFetch(input, init);
    }) as typeof fetch;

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
    for (const [who, email] of [['admin', 'admin@demomotors.in'], ['sales', 'priya.sharma@demomotors.in'], ['inventory', 'amit.patil@demomotors.in']] as const) {
      tokens[who] = (await call<ApiResponse<LoginResponse>>('POST', '/auth/login', undefined, { email, password: 'Demo@123' })).body.data.token;
    }
  });

  after(async () => {
    await app?.close();
    await cleanup?.();
    globalThis.fetch = realFetch;
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const message = { MessageSid: 'SM' + '1'.repeat(32), From: 'whatsapp:+919876501001', To: `whatsapp:${SANDBOX}`, Body: 'Is the Creta available?', NumMedia: '0' };
  const drain = () => app.get(WhatsAppService).drain();

  it('rejects webhooks without a valid Twilio signature', async () => {
    assert.equal((await twilio('', message, 'forged')).status, 403);
    assert.equal((await twilio('', { ...message, Body: 'changed' }, twilioSignature(TOKEN, WEBHOOK, message))).status, 403);
    assert.equal((await twilio('/status', { MessageSid: message.MessageSid, MessageStatus: 'read' }, 'forged')).status, 403);
    await drain();
    assert.equal(twilioCalls.length, 0);
  });

  it('accepts a signed message at once, and handles a repeat of it only once', async () => {
    const first = await twilio('', message);
    assert.equal(first.status, 200);
    assert.match(first.type, /text\/xml/);
    assert.equal(first.text, '<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
    assert.equal((await twilio('', message)).status, 200);
    await drain();
    // No AI key: the conversation is handed to staff and the customer told so, once.
    assert.equal(twilioCalls.length, 1);
    assert.equal(twilioCalls[0].get('To'), 'whatsapp:+919876501001');
    assert.equal(twilioCalls[0].get('From'), `whatsapp:${SANDBOX}`);
    assert.equal(twilioCalls[0].get('Body'), NOTICES.unavailable);
    assert.equal(twilioCalls[0].get('StatusCallback'), `${WEBHOOK}/status`);
  });

  it('shows WhatsApp conversations to staff who can see customers, and lets them reply', async () => {
    assert.equal((await call('GET', '/whatsapp/conversations', tokens.inventory)).status, 403);
    const list = await call<ApiListResponse<WhatsAppConversationSummary>>('GET', '/whatsapp/conversations', tokens.sales);
    assert.equal(list.status, 200);
    const [conversation] = list.body.data;
    assert.equal(conversation.customerId, 'CUS-0001');
    assert.equal(conversation.handover?.reason, 'ai_unavailable');
    assert.equal(conversation.windowOpen, true);
    // Not part of anyone's ERP conversations.
    assert.equal((await call('GET', `/ai/conversations/${conversation.id}`, tokens.sales)).status, 404);

    assert.equal((await call('POST', `/whatsapp/conversations/${conversation.id}/reply`, tokens.sales, { message: '' })).status, 400);
    assert.equal((await call('POST', '/whatsapp/conversations/CNV-1/reply', tokens.sales, { message: 'Hi' })).status, 400);
    const replied = await call<ApiResponse<WhatsAppConversationDetail>>('POST', `/whatsapp/conversations/${conversation.id}/reply`, tokens.sales, { message: 'Yes, in white and grey.' });
    assert.equal(replied.status, 200);
    assert.equal(twilioCalls.at(-1)?.get('Body'), 'Yes, in white and grey.');
    assert.equal(replied.body.data.messages.at(-1)?.author, 'staff');

    const resumed = await call<ApiResponse<WhatsAppConversationDetail>>('POST', `/whatsapp/conversations/${conversation.id}/resume`, tokens.sales);
    assert.equal(resumed.body.data.handover, undefined);
  });

  it('records delivery statuses from signed callbacks', async () => {
    const sid = `SM${'1'.padStart(32, 'a')}`;
    const params = { MessageSid: sid, MessageStatus: 'undelivered', ErrorCode: '63016', AccountSid: env.TWILIO_ACCOUNT_SID };
    assert.equal((await twilio('/status', params)).status, 200);
    const [conversation] = (await call<ApiListResponse<WhatsAppConversationSummary>>('GET', '/whatsapp/conversations', tokens.admin)).body.data;
    const detail = await call<ApiResponse<WhatsAppConversationDetail>>('GET', `/whatsapp/conversations/${conversation.id}`, tokens.admin);
    const entry = detail.body.data.deliveries.find((d) => d.sid === sid);
    assert.deepEqual([entry?.status, entry?.errorCode], ['undelivered', '63016']);
  });

  it('reports the set-up to administrators only, without the token', async () => {
    assert.equal((await call('GET', '/whatsapp/status', tokens.sales)).status, 403);
    const res = await call<ApiResponse<WhatsAppStatus>>('GET', '/whatsapp/status', tokens.admin);
    assert.deepEqual(res.body.data, { configured: true, sandbox: true, number: SANDBOX, webhookUrl: WEBHOOK, statusCallbackUrl: `${WEBHOOK}/status` });
    assert.ok(!res.text.includes(TOKEN));
  });

  it('leaves the data consistent and the rest of the API working', async () => {
    await drain();
    assert.deepEqual(integrityProblems(await loadDataSet(dataDir, SEED_DIR)), []);
    assert.equal((await call('GET', '/crm/customers', tokens.admin)).status, 200);
  });
});
