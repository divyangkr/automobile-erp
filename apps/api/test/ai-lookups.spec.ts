import 'reflect-metadata';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import type Anthropic from '@anthropic-ai/sdk';
import { Logger, type INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { AuthUser, Booking, Invoice, Role, RoleKey } from '@erp/shared-types';
import type OpenAI from 'openai';
import { AppModule } from '../src/app.module';
import { AgentRegistry } from '../src/modules/ai/agent.registry';
import { ERP_AGENTS } from '../src/modules/ai/agents';
import { loadAiConfig } from '../src/modules/ai/ai.config';
import { AiOrchestrator, LOOKUP_LIMITS } from '../src/modules/ai/ai.orchestrator';
import type { AiProvider, AiRequest, AiResult, AiToolCall } from '../src/modules/ai/providers/ai-provider';
import { ClaudeProvider } from '../src/modules/ai/providers/claude.provider';
import { OpenAiProvider } from '../src/modules/ai/providers/openai.provider';
import { CustomerLookups } from '../src/modules/ai/tools/customer-lookups';
import { matching, MAX_ROWS } from '../src/modules/ai/tools/erp-lookups';
import { TOOL_CATALOGUE } from '../src/modules/ai/tools/tool-catalogue';
import { TOOL_RUNNER, type ToolRunner } from '../src/modules/ai/tools/tool-runner';
import { makeTempDir, SEED_DIR } from './helpers';

/** AI-6: the read-only lookups on the seed data, and the orchestrator's loop with a scripted provider. No network. */

type Rows = { total: number; shown: number; records: Record<string, unknown>[] };

const seed = <T>(file: string) => JSON.parse(readFileSync(path.join(SEED_DIR, `${file}.json`), 'utf8')) as T[];
const userAs = (role: RoleKey): AuthUser => {
  const r = seed<Role>('roles').find((x) => x.id === role)!;
  return { id: `USR-${role}`, name: 'Test User', email: `${role}@example.test`, role, roleName: r.name, permissions: r.permissions, isActive: true } as unknown as AuthUser;
};
const sales = userAs('sales_executive');
const admin = userAs('admin');

/** Answers with the scripted rounds of tool calls in turn, then with text. */
class ScriptedProvider implements AiProvider {
  readonly name = 'fake';
  readonly keyName = 'FAKE_API_KEY';
  readonly models = { small: 'fake-1', medium: 'fake-2' };
  requests: AiRequest[] = [];
  constructor(private readonly rounds: AiToolCall[][]) {}
  isConfigured() {
    return true;
  }
  async generate(request: AiRequest): Promise<AiResult> {
    this.requests.push(structuredClone(request));
    const calls = request.answerNow ? undefined : this.rounds[this.requests.length - 1];
    const usage = { inputTokens: 10, outputTokens: 2 };
    if (calls) return { text: '', model: 'fake-1', stopReason: 'other', usage, toolCalls: calls, continuation: `round ${this.requests.length}` };
    return { text: 'the answer', model: 'fake-1', stopReason: 'complete', usage };
  }
}

describe('AI-6 lookups', () => {
  let app: INestApplicationContext;
  let runner: ToolRunner;
  let cleanup: () => Promise<void>;
  const find = async (name: string, input: object = {}) => (await runner.run(name, input, admin.permissions)) as Rows;

  before(async () => {
    Logger.overrideLogger(false);
    const temp = await makeTempDir();
    cleanup = temp.cleanup;
    process.env.NODE_ENV = 'test';
    process.env.MOCK_DATA_DIR = SEED_DIR;
    process.env.MOCK_DATA_RUNTIME_DIR = temp.dir;
    app = await NestFactory.createApplicationContext(AppModule, { logger: false });
    runner = app.get<ToolRunner>(TOOL_RUNNER, { strict: false });
  });

  after(async () => {
    await app?.close();
    await cleanup?.();
  });

  describe('the lookups', () => {
    it('are all read-only, with strict input schemas; other tools have no spec', () => {
      const built = TOOL_CATALOGUE.filter((t) => runner.spec(t.name));
      assert.deepEqual(built.map((t) => t.name).sort(), [
        'check_stock',
        'dashboard_summary',
        'finance_report',
        'find_booking',
        'find_customer',
        'find_invoice',
        'find_lead',
        'find_registration',
        'outstanding_summary',
        'sales_report',
        'team_summary',
      ]);
      for (const tool of built) {
        assert.equal(tool.access, 'read', tool.name);
        const { parameters } = runner.spec(tool.name)!;
        assert.equal(parameters.additionalProperties, false);
        assert.deepEqual(parameters.required, Object.keys(parameters.properties));
      }
      assert.equal(runner.spec('toString'), undefined);
    });

    it('find a customer by name in any order or by phone, without email or street address', async () => {
      for (const search of ['mehta anil', '+91 98765 01001', 'CUS-0001']) {
        const { total, records } = await find('find_customer', { search });
        assert.equal(total, 1, search);
        assert.deepEqual(records[0], { id: 'CUS-0001', name: 'Anil Mehta', phone: '9876501001', city: 'Pune' });
      }
      assert.equal((await find('find_customer', { search: 'nobody at all' })).total, 0);
    });

    it('find leads by status, without their notes', async () => {
      const { records } = await find('find_lead', { search: null, status: 'lost' });
      assert.ok(records.length > 0 && records.every((l) => l.status === 'lost' && !('notes' in l)));
    });

    it('find bookings by reference, and by state', async () => {
      const one = await find('find_booking', { search: 'BK/26-27/0001', filter: null });
      assert.deepEqual([one.total, one.records[0].status, one.records[0].deliveredOn], [1, 'completed', '2026-09-20']);
      const bookings = seed<Booking>('bookings');
      assert.equal((await find('find_booking', { filter: 'delivered' })).total, bookings.filter((b) => b.status === 'completed').length);
      const waiting = await find('find_booking', { filter: 'no_vehicle' });
      assert.ok(waiting.records.every((b) => b.allocatedVehicle === 'none yet'));
    });

    it('give the total when there are more than fit', async () => {
      const all = await find('find_booking');
      assert.equal(all.total, seed('bookings').length);
      assert.equal(all.shown, MAX_ROWS);
      assert.equal(all.records.length, MAX_ROWS);
    });

    it('check stock by variant', async () => {
      const { records } = await find('check_stock', { search: 'hatchback' });
      assert.ok(records.length > 0 && records.every((r) => r.model === 'Hatchback' && typeof r.readyInStock === 'number'));
    });

    it('add up what is owed on active invoices only', async () => {
      const { totalOutstanding, total } = (await runner.run('outstanding_summary', {}, admin.permissions)) as Rows & { totalOutstanding: number };
      const [unpaid, partly] = await Promise.all([find('find_invoice', { payment: 'unpaid' }), find('find_invoice', { payment: 'partially_paid' })]);
      assert.equal(total, unpaid.total + partly.total);
      const owed = [...unpaid.records, ...partly.records].reduce((sum, i) => sum + (i.outstanding as number), 0);
      assert.equal(totalOutstanding, owed);
      assert.equal((await find('find_invoice', { search: seed<Invoice>('invoices')[0].invoiceNumber })).total, 1);
    });

    it('refuse input that does not match', async () => {
      for (const [name, input] of [['find_customer', {}], ['find_booking', { filter: 'everything' }], ['check_stock', { sql: '1' }], ['find_lead', undefined]] as const) {
        await assert.rejects(runner.run(name, input, admin.permissions), name);
      }
      await assert.rejects(runner.run('record_payment', {}, admin.permissions));
    });

    it('find registrations by plate and by state, and bookings without one', async () => {
      for (const search of ['MH12VK4521', 'MH 12 VK 4521']) {
        const { total, records } = await find('find_registration', { search });
        assert.deepEqual([total, records[0]?.registrationNumber, records[0]?.missingDocuments], [1, 'MH12VK4521', []], search);
      }
      const objections = await find('find_registration', { filter: 'objection' });
      assert.ok(objections.total > 0 && objections.records.every((r) => (r.openObjections as unknown[]).length > 0));
      assert.ok((await find('find_registration', { filter: 'not_started' })).records.every((r) => r.stage === 'not_started'));
    });

    it('summarise a period, leaving out what the user may not read', async () => {
      const period = { from: '2026-09-01', to: '2026-09-30' };
      const bookings = seed<Booking>('bookings');
      const delivered = bookings.filter((b) => b.status === 'completed' && b.completedOn!.startsWith('2026-09')).length;
      const report = (await runner.run('sales_report', period, admin.permissions)) as { delivered: number; byModel: { delivered: number }[] };
      assert.equal(report.delivered, delivered);
      assert.equal(report.byModel.reduce((sum, m) => sum + m.delivered, 0), delivered);
      const all = (await runner.run('dashboard_summary', period, admin.permissions)) as Record<string, unknown>;
      assert.deepEqual(Object.keys(all), ['period', 'sales', 'bookingsMade', 'leads', 'stockNow']);
      assert.deepEqual(Object.keys((await runner.run('dashboard_summary', period, ['bookings:read'])) as object), ['period', 'bookingsMade']);
      await assert.rejects(runner.run('finance_report', { from: '2026-09-30', to: '2026-09-01' }, admin.permissions));
    });

    it('match every word', () => {
      const text = (s: string) => [s];
      assert.deepEqual(matching(['Anil Mehta Sedan', 'Anil Rao Sedan'], 'sedan mehta', text), ['Anil Mehta Sedan']);
      assert.equal(matching(['a', 'b'], undefined, text).length, 2);
    });
  });

  describe('customer lookups (WhatsApp)', () => {
    it('shows the catalogue by body type, without stock counts or costs', async () => {
      const lookups = app.get(CustomerLookups, { strict: false });
      const result = (await lookups.run('car_catalogue', { search: null, bodyType: 'suv' }, '+919999999999')) as { total: number; cars: Record<string, unknown>[] };
      assert.ok(result.total > 0);
      for (const car of result.cars) {
        assert.equal(car.bodyType, 'suv');
        assert.equal(typeof car.inStockNow, 'boolean');
        assert.ok(!('inStock' in car) && !('purchasePrice' in car));
      }
    });

    it("gives only the writer's own records, found by the conversation's number", async () => {
      const lookups = app.get(CustomerLookups, { strict: false });
      const mine = JSON.stringify(await lookups.run('my_records', {}, '+919876501001'));
      assert.ok(mine.includes('BK/26-27/0013') && mine.includes('Anil Mehta'));
      assert.ok(!mine.includes('BK/26-27/0001"'), "another customer's booking");
      // A quotation is at the catalogue price, for the writer only, and asking twice does not make two.
      const asked = { car: 'Sedan VX', colour: null, discount: 50000, exShowroomPrice: 1 };
      await assert.rejects(lookups.run('send_quotation', asked, '+919876501001'));
      const quote = () => lookups.run('send_quotation', { car: 'Sedan VX', colour: null }, '+919876501001') as Promise<{ quotation: { number: string; total: number; exShowroomPrice: number } }>;
      const first = await quote();
      assert.equal(first.quotation.total, first.quotation.exShowroomPrice);
      assert.equal((await quote()).quotation.number, first.quotation.number);
      await assert.rejects(lookups.run('send_quotation', { car: 'Sedan VX', colour: null }, '+919000000000'));
      assert.deepEqual(await lookups.run('my_records', {}, '+919000000000'), { found: false, note: 'No records for this WhatsApp number.' });
      // The tool takes no number: the model cannot choose whose records to read.
      assert.deepEqual(lookups.specs().find((s) => s.name === 'my_records')?.parameters.properties, {});
    });
  });

  describe('the loop', () => {
    const orchestrator = (provider: AiProvider) => new AiOrchestrator(provider, new AgentRegistry(ERP_AGENTS), runner);
    const ask = (provider: AiProvider, user = sales, agentId = 'sales') => orchestrator(provider).handle({ message: 'Where is the car?', agentId }, user);

    it('runs what the model asks for and sends the result back', async () => {
      const provider = new ScriptedProvider([[{ id: 'c1', name: 'find_booking', input: { search: 'BK/26-27/0001', filter: null } }]]);
      const reply = await ask(provider);
      assert.equal(reply.reply, 'the answer');
      assert.deepEqual(reply.lookups, ['find_booking']);
      assert.deepEqual(reply.usage, { inputTokens: 20, outputTokens: 4 });
      assert.deepEqual(provider.requests[0].tools!.map((t) => t.name), ['find_customer', 'find_lead', 'find_booking', 'check_stock', 'find_registration']);
      const [step] = provider.requests[1].steps!;
      assert.equal(step.continuation, 'round 1');
      assert.ok(step.results[0].output.includes('BK/26-27/0001') && !step.results[0].failed);
    });

    it("refuses a tool the agent or the user may not use, and one that changes records", async () => {
      const calls = ['find_invoice', 'draft_quotation', 'nonsense'].map((name, i) => ({ id: `c${i}`, name, input: {} }));
      // A change asked of the small model is asked again of the medium one, which then gets the refusals.
      const provider = new ScriptedProvider([calls, calls]);
      await ask(provider);
      assert.equal(provider.requests[1].tier, 'medium');
      assert.ok(provider.requests[2].steps![0].results.every((r) => r.failed && r.output.startsWith('Not run')));

      const noBookings = { ...userAs('admin'), permissions: userAs('admin').permissions.filter((p) => p !== 'bookings:read') };
      const other = new ScriptedProvider([[{ id: 'c1', name: 'find_booking', input: {} }]]);
      await ask(other, noBookings, 'management');
      assert.ok(!other.requests[0].tools!.some((t) => t.name === 'find_booking'));
      assert.equal(other.requests[1].steps![0].results[0].failed, true);
    });

    it('stops after the allowed rounds and lookups', async () => {
      const call = (n: number) => ({ id: `c${n}`, name: 'check_stock', input: { search: null } });
      const provider = new ScriptedProvider(Array.from({ length: 20 }, () => Array.from({ length: LOOKUP_LIMITS.perRound + 1 }, (_, n) => call(n))));
      const reply = await ask(provider);
      assert.equal(reply.reply, 'the answer');
      assert.equal(provider.requests.length, LOOKUP_LIMITS.rounds + 1);
      assert.equal(provider.requests.at(-1)!.answerNow, true);
      assert.equal(provider.requests[1].steps![0].results.filter((r) => r.failed).length, 1);
    });

    it('offers nothing in a conversation unless asked to', async () => {
      const provider = new ScriptedProvider([]);
      await orchestrator(provider).converse('sales', [{ role: 'user', text: 'Hi' }], sales);
      assert.equal(provider.requests[0].tools, undefined);
      assert.ok(provider.requests[0].instructions.includes('You cannot read or change ERP records'));
    });
  });

  describe('the providers', () => {
    const tool = { name: 'check_stock', description: 'Stock', parameters: { type: 'object' as const, properties: {}, required: [], additionalProperties: false as const } };
    const base: AiRequest = { tier: 'small', instructions: 'Be brief.', turns: [{ role: 'user', text: 'Hi' }], maxOutputTokens: 100, tools: [tool] };

    it('OpenAI: passes tools, reads calls and replays the round', async () => {
      const sent: OpenAI.Responses.ResponseCreateParamsNonStreaming[] = [];
      const output = [{ type: 'reasoning', id: 'r', summary: [], encrypted_content: 'x' }, { type: 'function_call', call_id: 'c1', name: 'check_stock', arguments: '{"search":null}' }];
      const provider = new OpenAiProvider(loadAiConfig({ OPENAI_API_KEY: 'k' }), {
        create: async (params) => {
          sent.push(params);
          return { model: 'gpt-6-luna', status: 'completed', output } as unknown as OpenAI.Responses.Response;
        },
      });
      const result = await provider.generate(base);
      assert.deepEqual(result.toolCalls, [{ id: 'c1', name: 'check_stock', input: { search: null } }]);
      await provider.generate({ ...base, answerNow: true, steps: [{ continuation: result.continuation, results: [{ id: 'c1', output: '{}' }] }] });
      assert.deepEqual([sent[0].tool_choice, sent[1].tool_choice, sent[0].store], ['auto', 'none', false]);
      assert.deepEqual(sent[1].input, [{ role: 'user', content: 'Hi' }, ...output, { type: 'function_call_output', call_id: 'c1', output: '{}' }]);
    });

    it('Claude: passes tools, reads calls and replays the round', async () => {
      const sent: Anthropic.Beta.Messages.MessageCreateParamsNonStreaming[] = [];
      const content = [{ type: 'tool_use', id: 'c1', name: 'check_stock', input: { search: null } }];
      const provider = new ClaudeProvider(loadAiConfig({ AI_PROVIDER: 'claude', ANTHROPIC_API_KEY: 'k' }), {
        create: async (params) => {
          sent.push(params);
          return { model: 'claude-opus-5-5', stop_reason: 'tool_use', content, usage: { input_tokens: 1, output_tokens: 1 } } as unknown as Anthropic.Beta.Messages.BetaMessage;
        },
      });
      const result = await provider.generate(base);
      assert.deepEqual(result.toolCalls, [{ id: 'c1', name: 'check_stock', input: { search: null } }]);
      await provider.generate({ ...base, steps: [{ continuation: result.continuation, results: [{ id: 'c1', output: 'no', failed: true }] }] });
      assert.deepEqual(sent[0].tool_choice, { type: 'auto' });
      assert.deepEqual(sent[1].messages.slice(1), [
        { role: 'assistant', content },
        { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'c1', content: 'no', is_error: true }] },
      ]);
    });
  });
});
