import 'reflect-metadata';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { after, before, beforeEach, describe, it } from 'node:test';
import { HttpException, Logger, type StreamableFile } from '@nestjs/common';
import type { AuthUser, Conversation, ConversationMessage, ConversationStreamEvent, Role, RoleKey } from '@erp/shared-types';
import { JsonFileStore } from '../src/common/data/json-file-store';
import { AgentRegistry } from '../src/modules/ai/agent.registry';
import { ERP_AGENTS } from '../src/modules/ai/agents';
import { AiOrchestrator } from '../src/modules/ai/ai.orchestrator';
import { ConversationContacts } from '../src/modules/ai/conversations/conversation.contacts';
import { buildTurns, TRIMMED_NOTE } from '../src/modules/ai/conversations/conversation.context';
import { CONVERSATION_ID, mobileNumbersIn, redactSecrets } from '../src/modules/ai/conversations/conversation.safety';
import { ConversationService, type ConversationSettings } from '../src/modules/ai/conversations/conversation.service';
import { JsonConversationStore } from '../src/modules/ai/conversations/conversation.store';
import { streamTurn } from '../src/modules/ai/conversations/conversation.stream';
import { AiProviderError, type AiProvider, type AiRequest } from '../src/modules/ai/providers/ai-provider';
import { CustomersRepository } from '../src/modules/crm/customers.repository';
import { LeadsRepository } from '../src/modules/crm/leads.repository';
import { makeTempDir, SEED_DIR, testConfig } from './helpers';

/** AI-3: conversations with a fake provider and the real JSON store in a temporary folder. No network. */

const roles = JSON.parse(readFileSync(path.join(SEED_DIR, 'roles.json'), 'utf8')) as Role[];
const userAs = (role: RoleKey, id = `USR-${role}`): AuthUser => {
  const r = roles.find((x) => x.id === role)!;
  return { id, name: 'Test User', email: `${role}@example.test`, role, roleName: r.name, permissions: r.permissions, isActive: true } as unknown as AuthUser;
};
const admin = userAs('admin');
const sales = userAs('sales_executive');
const accounts = userAs('accounts_executive');

const readAll = async (file: StreamableFile): Promise<ConversationStreamEvent[]> => {
  let text = '';
  for await (const chunk of file.getStream()) text += String(chunk);
  return text.trim().split('\n').map((line) => JSON.parse(line) as ConversationStreamEvent);
};

/** Answers "reply n"; can be told to fail or to wait. */
class FakeProvider implements AiProvider {
  readonly name = 'fake';
  readonly keyName = 'FAKE_API_KEY';
  readonly models = { small: 'fake-1', medium: 'fake-2' };
  requests: AiRequest[] = [];
  failNext = false;
  hold?: Promise<void>;
  isConfigured() {
    return true;
  }
  async generate(request: AiRequest) {
    this.requests.push(structuredClone(request));
    if (this.hold) await this.hold;
    if (this.failNext) {
      this.failNext = false;
      throw new AiProviderError('unavailable', 'down');
    }
    return { text: `reply ${this.requests.length}`, model: 'fake-1', stopReason: 'complete' as const, usage: { inputTokens: 10, outputTokens: 5 } };
  }
}

async function statusOf(promise: Promise<unknown>): Promise<number> {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof HttpException, String(error));
    return error.getStatus();
  }
  assert.fail('expected a failure');
}

const message = (role: 'user' | 'assistant', text: string, n: number): ConversationMessage => ({ id: `MSG-${n}`, role, text, at: '2026-12-12T10:00:00.000Z' });

describe('AI-3 conversations', () => {
  let dir = '';
  let cleanup: () => Promise<void>;
  let provider: FakeProvider;
  let service: ConversationService;
  let clock: Date;
  let settings: ConversationSettings;

  before(() => Logger.overrideLogger(false));

  beforeEach(async () => {
    await cleanup?.();
    ({ dir, cleanup } = await makeTempDir());
    const store = new JsonFileStore(testConfig({ runtimeDir: dir }));
    const registry = new AgentRegistry(ERP_AGENTS);
    provider = new FakeProvider();
    clock = new Date('2026-12-12T10:00:00.000Z');
    settings = { conversationIdleMs: 30 * 60_000, conversationMaxMessages: 40 };
    service = new ConversationService(
      new JsonConversationStore(store),
      new AiOrchestrator(provider, registry),
      registry,
      new ConversationContacts(new CustomersRepository(store), new LeadsRepository(store)),
      settings,
      () => clock,
    );
  });

  after(async () => cleanup?.());

  describe('streamed answers', () => {
    it('sends progress, then the stored answer', async () => {
      const file = await streamTurn(async (onProgress) => {
        onProgress({ type: 'lookup', tools: ['check_stock'] });
        onProgress({ type: 'text', text: 'rep' });
        return service.create({ message: 'Which cars are in stock?' }, sales, onProgress);
      });
      const events = await readAll(file);
      assert.deepEqual(events.map((e) => e.type), ['lookup', 'text', 'done']);
      const last = events.at(-1);
      assert.ok(last?.type === 'done' && last.data.reply?.text === 'reply 1');
    });

    it('throws a failure before anything was sent, and sends a later one as the last event', async () => {
      provider.failNext = true;
      assert.equal(await statusOf(streamTurn((onProgress) => service.create({ message: 'Stock?' }, sales, onProgress))), 502);
      provider.failNext = true;
      const events = await readAll(
        await streamTurn((onProgress) => {
          onProgress({ type: 'text', text: 'x' });
          return service.create({ message: 'Stock?' }, sales, onProgress);
        }),
      );
      const last = events.at(-1);
      assert.ok(last?.type === 'error' && last.statusCode === 502);
      assert.deepEqual(await service.list(sales), []);
    });
  });

  describe('create and retrieve', () => {
    it('creates a conversation with its first message and answer, under a random ID', async () => {
      const turn = await service.create({ message: 'What is outstanding on our invoices?' }, admin);
      assert.match(turn.conversation.id, CONVERSATION_ID);
      assert.equal(turn.conversation.agentId, 'finance');
      assert.equal(turn.routing?.mode, 'auto');
      assert.equal(turn.conversation.userId, admin.id);
      assert.equal(turn.conversation.channel, 'erp');
      assert.equal(turn.conversation.status, 'active');
      assert.equal(turn.conversation.createdAt, '2026-12-12T10:00:00.000Z');
      assert.equal(turn.conversation.expiresAt, '2026-12-12T10:30:00.000Z');
      assert.equal(turn.conversation.messageCount, 2);
      assert.equal(turn.reply?.text, 'reply 1');
      assert.equal(turn.reply?.role, 'assistant');

      const detail = await service.get(turn.conversation.id, admin);
      assert.deepEqual(detail.messages.map((m) => [m.id, m.role, m.text]), [
        ['MSG-001', 'user', 'What is outstanding on our invoices?'],
        ['MSG-002', 'assistant', 'reply 1'],
      ]);
      assert.equal(detail.title, 'What is outstanding on our invoices?');
    });

    it('creates an empty conversation with a chosen agent, and needs a message or an agent', async () => {
      const turn = await service.create({ agentId: 'sales' }, sales);
      assert.equal(turn.conversation.messageCount, 0);
      assert.equal(turn.reply, undefined);
      assert.equal(provider.requests.length, 0);
      assert.equal(await statusOf(service.create({}, sales)), 400);
      assert.equal(await statusOf(service.create({ agentId: 'finance' }, sales)), 403);
      assert.equal(await statusOf(service.create({ agentId: 'nobody' }, sales)), 404);
    });

    it('stores conversations in ai-conversations.json', async () => {
      const turn = await service.create({ agentId: 'sales', message: 'Hello' }, sales);
      const saved = JSON.parse(await readFile(path.join(dir, 'ai-conversations.json'), 'utf8')) as Conversation[];
      assert.deepEqual(saved.map((c) => [c.id, c.messages.length]), [[turn.conversation.id, 2]]);
    });

    it('lists only the user\'s own conversations, most recent first, without messages', async () => {
      const first = await service.create({ agentId: 'sales', message: 'First' }, sales);
      clock = new Date('2026-12-12T10:05:00.000Z');
      const second = await service.create({ agentId: 'sales', message: 'Second' }, sales);
      await service.create({ agentId: 'finance', message: 'Not yours' }, accounts);
      const listed = await service.list(sales);
      assert.deepEqual(listed.map((c) => c.id), [second.conversation.id, first.conversation.id]);
      assert.ok(listed.every((c) => !('messages' in c)));
    });
  });

  describe('messages and history', () => {
    it('sends the earlier messages with each new one and stores both against the conversation', async () => {
      const a = await service.create({ agentId: 'sales', message: 'I need a quote' }, sales);
      const b = await service.create({ agentId: 'sales', message: 'Another customer entirely' }, sales);
      clock = new Date('2026-12-12T10:10:00.000Z');
      const turn = await service.send(a.conversation.id, 'For the diesel model', sales);

      assert.deepEqual(provider.requests.at(-1)!.turns, [
        { role: 'user', text: 'I need a quote' },
        { role: 'assistant', text: 'reply 1' },
        { role: 'user', text: 'For the diesel model' },
      ]);
      assert.equal(turn.conversation.messageCount, 4);
      assert.equal(turn.conversation.expiresAt, '2026-12-12T10:40:00.000Z');
      assert.equal(turn.historyTrimmed, false);
      assert.equal((await service.get(b.conversation.id, sales)).messages.length, 2);
      assert.ok(!JSON.stringify(provider.requests.at(-1)).includes('Another customer'));
    });

    it('keeps conversations isolated: other users get 404, and malformed IDs are never found', async () => {
      const own = await service.create({ agentId: 'customer-engagement', message: 'Draft a thank-you note' }, sales);
      const otherSales = userAs('sales_executive', 'USR-other');
      assert.equal(await statusOf(service.get(own.conversation.id, otherSales)), 404);
      assert.equal(await statusOf(service.send(own.conversation.id, 'Hi', otherSales)), 404);
      assert.equal(await statusOf(service.end(own.conversation.id, otherSales)), 404);
      assert.equal(await statusOf(service.get(own.conversation.id, admin)), 404);
      assert.equal(await statusOf(service.get('CNV-00000000-0000-4000-8000-000000000000', sales)), 404);
    });

    it('stores nothing when the provider fails', async () => {
      const c = await service.create({ agentId: 'sales', message: 'Hello' }, sales);
      provider.failNext = true;
      assert.equal(await statusOf(service.send(c.conversation.id, 'Will fail', sales)), 502);
      assert.equal((await service.get(c.conversation.id, sales)).messages.length, 2);
      provider.failNext = true;
      assert.equal(await statusOf(service.create({ agentId: 'sales', message: 'Will fail' }, sales)), 502);
      assert.equal((await service.list(sales)).length, 1);
    });

    it('refuses a second message while the first is being answered', async () => {
      const c = await service.create({ agentId: 'sales', message: 'Hello' }, sales);
      let release = () => {};
      provider.hold = new Promise((resolve) => (release = resolve));
      const first = service.send(c.conversation.id, 'One', sales);
      while (provider.requests.length < 2) await new Promise((resolve) => setImmediate(resolve));
      assert.equal(await statusOf(service.send(c.conversation.id, 'Two', sales)), 409);
      release();
      provider.hold = undefined;
      assert.equal((await first).conversation.messageCount, 4);
    });

    it('checks the agent permission again on every message', async () => {
      const c = await service.create({ agentId: 'finance', message: 'Outstanding?' }, accounts);
      const demoted = { ...accounts, permissions: accounts.permissions.filter((p) => p !== 'invoices:read') };
      assert.equal(await statusOf(service.send(c.conversation.id, 'And now?', demoted)), 403);
    });

    it('removes API keys, tokens and passwords before storing or sending', async () => {
      const c = await service.create({ agentId: 'sales', message: 'My key is sk-ant-api03-abcdefghijklmnopqrstuvwxyz and password: hunter22' }, sales);
      const sent = JSON.stringify(provider.requests);
      const stored = JSON.stringify(await service.get(c.conversation.id, sales));
      for (const text of [sent, stored]) {
        assert.ok(!text.includes('sk-ant-api03') && !text.includes('hunter22'), text);
        assert.ok(text.includes('[removed]'));
      }
    });
  });

  describe('expiry and termination', () => {
    it('expires an idle conversation and refuses new messages', async () => {
      const c = await service.create({ agentId: 'sales', message: 'Hello' }, sales);
      clock = new Date('2026-12-12T10:30:00.000Z');
      const detail = await service.get(c.conversation.id, sales);
      assert.equal(detail.status, 'expired');
      assert.equal(detail.endReason, 'expired');
      assert.equal(detail.endedAt, '2026-12-12T10:30:00.000Z');
      assert.equal(await statusOf(service.send(c.conversation.id, 'Still there?', sales)), 409);
      assert.equal(provider.requests.length, 1);
    });

    it('ends a conversation on request; ending again changes nothing', async () => {
      const c = await service.create({ agentId: 'sales' }, sales);
      const ended = await service.end(c.conversation.id, sales);
      assert.equal(ended.status, 'ended');
      assert.equal(ended.endReason, 'user');
      assert.equal(await statusOf(service.send(c.conversation.id, 'Hello', sales)), 409);
      clock = new Date('2026-12-13T10:00:00.000Z');
      assert.deepEqual(await service.end(c.conversation.id, sales), ended);
    });

    it('ends a conversation when it reaches the message limit', async () => {
      settings.conversationMaxMessages = 4;
      const c = await service.create({ agentId: 'sales', message: 'One' }, sales);
      const turn = await service.send(c.conversation.id, 'Two', sales);
      assert.equal(turn.conversation.status, 'ended');
      assert.equal(turn.conversation.endReason, 'limit');
      assert.equal(turn.reply?.text, 'reply 2');
      assert.equal(await statusOf(service.send(c.conversation.id, 'Three', sales)), 409);
    });
  });

  describe('context window', () => {
    const history = Array.from({ length: 30 }, (_, i) => message(i % 2 === 0 ? 'user' : 'assistant', `message ${i + 1}`, i + 1));

    it('keeps the newest messages within the limits and starts with a user turn', () => {
      const { turns, trimmed } = buildTurns(history, 'next', { messages: 5, characters: 10_000 });
      assert.equal(trimmed, true);
      assert.deepEqual(turns.map((t) => t.text), ['message 27', 'message 28', 'message 29', 'message 30', 'next']);
      assert.equal(turns[0].role, 'user');
    });

    it('trims by characters too, and sends everything when it fits', () => {
      const long = [message('user', 'x'.repeat(500), 1), message('assistant', 'y'.repeat(500), 2)];
      assert.deepEqual(buildTurns(long, 'next', { messages: 20, characters: 800 }), { turns: [{ role: 'user', text: 'next' }], trimmed: true });
      assert.equal(buildTurns(long, 'next', { messages: 20, characters: 5000 }).trimmed, false);
    });

    it('tells the agent when older messages were left out', async () => {
      const c = await service.create({ agentId: 'sales', message: 'start' }, sales);
      for (let i = 0; i < 11; i++) await service.send(c.conversation.id, `turn ${i}`, sales);
      assert.ok(!provider.requests[5].instructions.includes(TRIMMED_NOTE));
      const turn = await service.send(c.conversation.id, 'last', sales);
      assert.equal(turn.historyTrimmed, true);
      assert.ok(provider.requests.at(-1)!.instructions.includes(TRIMMED_NOTE));
      assert.equal(provider.requests.at(-1)!.turns[0].role, 'user');
    });
  });

  describe('CRM links', () => {
    it('links the one customer whose mobile number is in the first message', async () => {
      const c = await service.create({ agentId: 'customer-engagement', message: 'Draft a reminder for +91 98765 01001' }, sales);
      assert.equal(c.conversation.customerId, 'CUS-0001');
      assert.equal(c.conversation.leadId, undefined);
      assert.ok(provider.requests[0].instructions.includes('customer CUS-0001'));
      assert.ok(!provider.requests[0].instructions.includes('Test User'));
    });

    it('links a lead when no customer has the number, and nothing when no record matches', async () => {
      const lead = await service.create({ agentId: 'sales', message: 'Follow up 9876501028' }, sales);
      assert.equal(lead.conversation.leadId, 'LEAD-0001');
      assert.equal(lead.conversation.customerId, undefined);
      const none = await service.create({ agentId: 'sales', message: 'Call 9000000000' }, sales);
      assert.equal(none.conversation.leadId ?? none.conversation.customerId, undefined);
    });

    it('checks links the user gives: the record must exist and the user must be allowed to see it', async () => {
      const viaLead = await service.create({ agentId: 'sales', leadId: 'LEAD-0003' }, sales);
      assert.equal(viaLead.conversation.customerId, 'CUS-0002');
      assert.equal(await statusOf(service.create({ agentId: 'sales', customerId: 'CUS-9999' }, sales)), 400);
      assert.equal(await statusOf(service.create({ agentId: 'finance', leadId: 'LEAD-0001' }, accounts)), 403);
      assert.equal(await statusOf(service.create({ agentId: 'sales', customerId: 'CUS-0001', leadId: 'LEAD-0003' }, sales)), 400);
    });
  });

  describe('safety helpers', () => {
    it('finds Indian mobile numbers in common formats', () => {
      assert.deepEqual(mobileNumbersIn('Call 98765 01001, +91-9876501002 or 09876501003; not 12345 or 919876501001234'), [
        '9876501001',
        '9876501002',
        '9876501003',
      ]);
    });

    it('removes credentials but leaves ordinary text alone', () => {
      assert.equal(redactSecrets('Authorization: Bearer abcdefghijklmnopqrstuvwxyz'), 'Authorization: Bearer [removed]');
      assert.equal(redactSecrets('token=eyJhbGciOiJIUzI1.eyJzdWIiOiJVU1IwMDAx.c2lnbmF0dXJlMTIz'), 'token=[removed]');
      assert.equal(redactSecrets('The Creta costs ₹14,99,000 on-road.'), 'The Creta costs ₹14,99,000 on-road.');
    });

    it('accepts only CNV- and a version 4 UUID as a conversation ID', () => {
      assert.ok(CONVERSATION_ID.test('CNV-3f2b8c1e-4d5a-4b6c-9e7f-0a1b2c3d4e5f'));
      for (const bad of ['CNV-0001', '../ai-conversations', 'CNV-3F2B8C1E-4D5A-4B6C-9E7F-0A1B2C3D4E5F', 'cnv-3f2b8c1e-4d5a-4b6c-9e7f-0a1b2c3d4e5f']) {
        assert.ok(!CONVERSATION_ID.test(bad), bad);
      }
    });
  });
});
