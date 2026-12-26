import 'reflect-metadata';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, beforeEach, describe, it } from 'node:test';
import { HttpException, Logger } from '@nestjs/common';
import type { AuthUser, Role, RoleKey } from '@erp/shared-types';
import { JsonFileStore } from '../src/common/data/json-file-store';
import { AgentRegistry } from '../src/modules/ai/agent.registry';
import { ERP_AGENTS } from '../src/modules/ai/agents';
import { AiOrchestrator } from '../src/modules/ai/ai.orchestrator';
import { CHANNEL_WELCOME } from '../src/modules/ai/conversations/conversation.channels';
import { ConversationContacts } from '../src/modules/ai/conversations/conversation.contacts';
import { ConversationService } from '../src/modules/ai/conversations/conversation.service';
import { JsonConversationStore } from '../src/modules/ai/conversations/conversation.store';
import { AiProviderError, type AiProvider, type AiRequest } from '../src/modules/ai/providers/ai-provider';
import { CustomersRepository } from '../src/modules/crm/customers.repository';
import { LeadsRepository } from '../src/modules/crm/leads.repository';
import { formParams, isValidTwilioSignature, twilioSignature } from '../src/modules/whatsapp/twilio.signature';
import { TwilioWhatsAppSender, WhatsAppSendError, type OutgoingWhatsApp, type WhatsAppSender } from '../src/modules/whatsapp/twilio.sender';
import { loadWhatsAppConfig, type WhatsAppConfig } from '../src/modules/whatsapp/whatsapp.config';
import { JsonWhatsAppLogStore } from '../src/modules/whatsapp/whatsapp.log';
import { dueOnWhatsApp, isSendingHour } from '../src/modules/whatsapp/whatsapp.follow-ups';
import { quotationMessage } from '../src/modules/whatsapp/whatsapp.quotations';
import { parseFollowUp } from '../src/modules/ai/follow-up-reader';
import { enquiryName, indianMobile, knownName, leastBusy, needsLead, openWhatsAppFollowUp } from '../src/modules/whatsapp/whatsapp.leads';
import { isLaterStatus, maskNumber, NOTICES, parseInbound, parseStatus, splitForWhatsApp, toWhatsAppText, wantsPerson } from '../src/modules/whatsapp/whatsapp.messages';
import { WhatsAppService } from '../src/modules/whatsapp/whatsapp.service';
import { makeTempDir, SEED_DIR, testConfig } from './helpers';

/** AI-4: WhatsApp through Twilio, with a fake Twilio and a fake AI provider. No network. */

const SID = 'AC' + 'a'.repeat(32);
const config: WhatsAppConfig = {
  accountSid: SID,
  authToken: 'test-auth-token',
  number: '+14155238886',
  webhookUrl: 'https://erp.example.test/api/whatsapp/webhook',
  apiBaseUrl: 'https://twilio.invalid',
};
const roles = JSON.parse(readFileSync(path.join(SEED_DIR, 'roles.json'), 'utf8')) as Role[];
const userAs = (role: RoleKey): AuthUser => {
  const r = roles.find((x) => x.id === role)!;
  return { id: `USR-${role}`, name: 'Staff', email: `${role}@example.test`, role, roleName: r.name, permissions: r.permissions, isActive: true } as unknown as AuthUser;
};
const sales = userAs('sales_executive');

let sidCounter = 0;
const messageSid = () => `SM${String(++sidCounter).padStart(32, '0')}`;
const incoming = (from: string, body: string, sid = messageSid()) => ({ MessageSid: sid, From: `whatsapp:${from}`, To: 'whatsapp:+14155238886', Body: body, NumMedia: '0' });

class FakeAi implements AiProvider {
  readonly name = 'fake';
  readonly keyName = 'FAKE_API_KEY';
  readonly models = { small: 'fake-1', medium: 'fake-2' };
  requests: AiRequest[] = [];
  fail = false;
  isConfigured() {
    return true;
  }
  async generate(request: AiRequest) {
    this.requests.push(structuredClone(request));
    if (this.fail) throw new AiProviderError('unavailable', 'down');
    return { text: `answer ${this.requests.length}`, model: 'fake-1', stopReason: 'complete' as const, usage: { inputTokens: 1, outputTokens: 1 } };
  }
}

class FakeTwilio implements WhatsAppSender {
  sent: OutgoingWhatsApp[] = [];
  failures: WhatsAppSendError[] = [];
  async send(message: OutgoingWhatsApp) {
    const failure = this.failures.shift();
    if (failure) throw failure;
    this.sent.push(message);
    return { sid: `SM${String(this.sent.length).padStart(32, 'f')}`, status: 'queued' };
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

describe('Follow-ups from WhatsApp', () => {
  const today = '2026-12-18';
  it('checks what the model returns', () => {
    const reply = (dueOn: string, channel = 'call') => JSON.stringify({ needed: true, purpose: ' Call  about the SUV ', dueOn, channel });
    assert.deepEqual(parseFollowUp(reply('2026-12-21'), today), { purpose: 'Call about the SUV', dueOn: '2026-12-21', channel: 'call' });
    assert.equal(parseFollowUp(reply('2026-12-01'), today)?.dueOn, today);
    assert.equal(parseFollowUp(reply('2026-02-31'), today)?.dueOn, today);
    assert.equal(parseFollowUp(reply('2026-12-21', 'fax'), today)?.channel, 'whatsapp');
    assert.equal(parseFollowUp('{"needed":false}', today), undefined);
    assert.equal(parseFollowUp('Sorry, I cannot help.', today), undefined);
  });

  it('sends only due WhatsApp follow-ups, in working hours', () => {
    const base = { leadId: 'LEAD-0001', dueOn: today, channel: 'whatsapp' as const, status: 'pending' as const, createdAt: '', updatedAt: '' };
    const rows = [
      { ...base, id: 'due' },
      { ...base, id: 'late', dueOn: '2026-12-17' },
      { ...base, id: 'later', dueOn: '2026-12-19' },
      { ...base, id: 'call', channel: 'call' as const },
      { ...base, id: 'done', status: 'completed' as const },
      { ...base, id: 'todo', kind: 'todo' as const },
    ];
    assert.deepEqual(dueOnWhatsApp(rows, today).map((f) => f.id), ['due', 'late']);
    assert.equal(isSendingHour(new Date('2026-12-18T03:00:00Z')), false); // 08:30 in India
    assert.equal(isSendingHour(new Date('2026-12-18T04:00:00Z')), true); // 09:30
    assert.equal(isSendingHour(new Date('2026-12-18T14:30:00Z')), false); // 20:00
  });

  it('writes a quotation from its saved figures, without the internal notes', () => {
    const text = quotationMessage({
      id: 'QTN-0001', customerName: 'Asha', model: 'Sedan', variant: 'VX', colour: 'Ocean Blue', status: 'draft', quotationDate: today, validUntil: '2027-01-02',
      exShowroomPrice: 1145000, registrationCharges: 0, insuranceCharges: 42000, accessoriesCharges: 0, extendedWarrantyCharges: 0, otherCharges: 0, discount: 10000,
      totalAmount: 1177000, notes: 'Push hard', createdAt: '', updatedAt: '',
    } as never);
    for (const part of ['*Sedan VX* in Ocean Blue', 'Insurance: ₹42,000', 'Discount: −₹10,000', '*Total: ₹11,77,000*', 'Not included: registration.', '2 January 2027']) assert.ok(text.includes(part), part);
    assert.ok(!text.includes('Push hard') && !text.includes('Accessories'));
  });

  it('only picks the pending follow-up that came from WhatsApp', () => {
    const base = { leadId: 'LEAD-0001', dueOn: today, channel: 'call' as const, createdAt: '', updatedAt: '' };
    const staff = { ...base, id: 'FUP-1', status: 'pending' as const, purpose: 'Offer' };
    const done = { ...base, id: 'FUP-2', status: 'completed' as const, fromWhatsApp: true };
    const open = { ...base, id: 'FUP-3', status: 'pending' as const, fromWhatsApp: true };
    assert.equal(openWhatsAppFollowUp([staff, done], { leadId: 'LEAD-0001' }), undefined);
    assert.equal(openWhatsAppFollowUp([staff, done, open], { leadId: 'LEAD-0001' })?.id, 'FUP-3');
  });
});

/** What a number writing for the first time gets back from the fake model. */
const FIRST_ANSWER = `${CHANNEL_WELCOME.whatsapp}\n\nanswer 1`;

describe('AI-4 WhatsApp', () => {
  before(() => Logger.overrideLogger(false));

  describe('configuration', () => {
    it('reads the TWILIO_ settings and starts without them', () => {
      assert.deepEqual(loadWhatsAppConfig({}), { accountSid: '', authToken: '', number: '', webhookUrl: '', apiBaseUrl: 'https://api.twilio.com' });
      const c = loadWhatsAppConfig({
        TWILIO_ACCOUNT_SID: ` ${SID} `,
        TWILIO_AUTH_TOKEN: 'tok',
        TWILIO_WHATSAPP_NUMBER: 'whatsapp:+1 415 523 8886',
        TWILIO_WEBHOOK_URL: 'https://x.example/api/whatsapp/webhook/',
      });
      assert.equal(c.accountSid, SID);
      assert.equal(c.number, '+14155238886');
      assert.equal(c.webhookUrl, 'https://x.example/api/whatsapp/webhook');
      assert.throws(() => loadWhatsAppConfig({ TWILIO_ACCOUNT_SID: 'nope' }), /TWILIO_ACCOUNT_SID/);
      assert.throws(() => loadWhatsAppConfig({ TWILIO_WHATSAPP_NUMBER: '4155238886' }), /TWILIO_WHATSAPP_NUMBER/);
      assert.throws(() => loadWhatsAppConfig({ TWILIO_WEBHOOK_URL: 'http://x.example/hook' }), /https/);
    });
  });

  describe('signatures and webhook fields', () => {
    it('signs the URL and sorted parameters with HMAC-SHA1, and rejects any change', () => {
      const params = { To: 'whatsapp:+14155238886', Body: 'Hi', From: 'whatsapp:+919876501001' };
      const expected = createHmac('sha1', 'tok').update('https://h/x' + 'BodyHi' + 'Fromwhatsapp:+919876501001' + 'Towhatsapp:+14155238886').digest('base64');
      assert.equal(twilioSignature('tok', 'https://h/x', params), expected);
      assert.ok(isValidTwilioSignature('tok', 'https://h/x', params, expected));
      assert.ok(!isValidTwilioSignature('tok', 'https://h/x', { ...params, Body: 'Hi!' }, expected));
      assert.ok(!isValidTwilioSignature('tok', 'https://h/y', params, expected));
      assert.ok(!isValidTwilioSignature('other', 'https://h/x', params, expected));
      assert.ok(!isValidTwilioSignature('tok', 'https://h/x', params, undefined));
      assert.equal(formParams({ a: { b: 1 } }), undefined);
      assert.equal(formParams([]), undefined);
    });

    it('reads incoming messages and delivery statuses', () => {
      assert.deepEqual(parseInbound(incoming('+919876501001', ' Hello ', 'SM' + '1'.repeat(32))), {
        sid: 'SM' + '1'.repeat(32),
        contact: '+919876501001',
        text: 'Hello',
        kind: 'text',
      });
      assert.equal(parseInbound({ ...incoming('+919876501001', ''), NumMedia: '1' })?.kind, 'unsupported');
      assert.equal(parseInbound({ ...incoming('+919876501001', 'x'), From: '+919876501001' }), undefined);
      assert.equal(parseInbound({ ...incoming('+919876501001', 'x'), MessageSid: '../x' }), undefined);
      assert.deepEqual(parseStatus({ MessageSid: 'SM' + '2'.repeat(32), MessageStatus: 'undelivered', ErrorCode: '63016' }), {
        sid: 'SM' + '2'.repeat(32),
        status: 'undelivered',
        errorCode: '63016',
        errorMessage: undefined,
      });
      assert.equal(parseStatus({ MessageSid: 'SM' + '2'.repeat(32), MessageStatus: 'weird' }), undefined);
      assert.ok(isLaterStatus('read', 'delivered'));
      assert.ok(!isLaterStatus('delivered', 'read'));
      assert.ok(isLaterStatus('failed', 'sent'));
    });

    it('spots requests for a person, splits long replies and masks numbers', () => {
      for (const text of ['Can I talk to a person?', 'I want a human', 'please call me back', 'speak with your manager']) assert.ok(wantsPerson(text), text);
      for (const text of ['What is the price of the Creta?', 'Book a test drive', 'Is my agent code valid?']) assert.ok(!wantsPerson(text), text);
      const long = Array.from({ length: 40 }, (_, i) => `Sentence number ${i} is here.`).join(' ') + '\n\n' + 'x'.repeat(1700);
      const parts = splitForWhatsApp(long, 400);
      assert.ok(parts.every((p) => p.length <= 400));
      assert.equal(parts.join('').replace(/\s/g, ''), long.replace(/\s/g, ''));
      assert.equal(maskNumber('+919876501001'), '+91******1001');
    });
  });

  it('turns panel Markdown into WhatsApp formatting', () => {
    assert.equal(toWhatsAppText('### Your booking\nBalance **₹50,000** due\n- item'), '*Your booking*\nBalance *₹50,000* due\n- item');
  });

  describe('enquiries become leads', () => {
    it('reads the profile name, else uses a placeholder', () => {
      assert.equal(parseInbound({ ...incoming('+919876501001', 'Hi'), ProfileName: ' Asha  Rao ' })?.profileName, 'Asha  Rao');
      assert.deepEqual(enquiryName('Asha  Rao', '9876501001'), { name: 'Asha Rao', placeholder: false });
      assert.deepEqual(enquiryName('🙂', '9876501001'), { name: 'WhatsApp enquiry 1001', placeholder: true });
      assert.deepEqual(enquiryName(undefined, '9876501001'), { name: 'WhatsApp enquiry 1001', placeholder: true });
      assert.equal(indianMobile('+919876501001'), '9876501001');
      assert.equal(indianMobile('+447700900123'), undefined);
    });

    it('adds a lead only for a number that is not a customer and has no open lead', () => {
      assert.equal(needsLead('9876501001', [], []), true);
      assert.equal(needsLead('9876501001', [{ phone: '9876501001' }], []), false);
      assert.equal(needsLead('9876501001', [], [{ phone: '9876501001', status: 'contacted' }]), false);
      assert.equal(needsLead('9876501001', [], [{ phone: '9876501001', status: 'lost' }]), true);
    });

    it('gives the lead to the sales executive with the fewest open leads', () => {
      const execs = [
        { id: 'EMP-1', fullName: 'Zara', assignable: true },
        { id: 'EMP-2', fullName: 'Amit', assignable: true },
        { id: 'EMP-3', fullName: 'Anil', assignable: false },
      ];
      assert.equal(leastBusy(execs, []), 'EMP-2'); // tie: by name
      assert.equal(leastBusy(execs, [{ assignedToId: 'EMP-2', status: 'new' }, { assignedToId: 'EMP-1', status: 'lost' }]), 'EMP-1');
      assert.equal(leastBusy([execs[2]], []), undefined);
    });

    it('names a known number from the customer first, then the latest lead', () => {
      const leads = [
        { phone: '9876501001', fullName: 'Old', enquiryDate: '2026-01-01' },
        { phone: '9876501001', fullName: 'New', enquiryDate: '2026-06-01' },
      ];
      assert.equal(knownName('9876501001', [], leads), 'New');
      assert.equal(knownName('9876501001', [{ phone: '9876501001', fullName: 'Asha Rao' }], leads), 'Asha Rao');
      assert.equal(knownName('9876501002', [], leads), undefined);
    });
  });

  describe('Twilio sender', () => {
    it('posts the message form to the Messages API with Basic authentication', async () => {
      const calls: { url: string; init: RequestInit }[] = [];
      const sender = new TwilioWhatsAppSender(config, async (url, init) => {
        calls.push({ url: String(url), init: init! });
        return new Response(JSON.stringify({ sid: 'SM' + 'b'.repeat(32), status: 'queued' }), { status: 201 });
      });
      assert.deepEqual(await sender.send({ to: '+919876501001', body: 'Hello', statusCallback: 'https://h/status' }), { sid: 'SM' + 'b'.repeat(32), status: 'queued' });
      assert.equal(calls[0].url, `https://twilio.invalid/2010-04-01/Accounts/${SID}/Messages.json`);
      assert.equal((calls[0].init.headers as Record<string, string>).Authorization, `Basic ${Buffer.from(`${SID}:test-auth-token`).toString('base64')}`);
      const form = new URLSearchParams(String(calls[0].init.body));
      assert.deepEqual(Object.fromEntries(form), { From: 'whatsapp:+14155238886', To: 'whatsapp:+919876501001', Body: 'Hello', StatusCallback: 'https://h/status' });

      await sender.send({ to: '+919876501001', contentSid: 'HX' + 'c'.repeat(32), contentVariables: { 1: 'Asha' } });
      const template = new URLSearchParams(String(calls[1].init.body));
      assert.equal(template.get('ContentSid'), 'HX' + 'c'.repeat(32));
      assert.equal(template.get('ContentVariables'), '{"1":"Asha"}');
      assert.equal(template.get('Body'), null);
    });

    it('reports refusals with Twilio\'s code, and marks busy or unreachable as retryable', async () => {
      const refusing = new TwilioWhatsAppSender(config, async () => new Response(JSON.stringify({ code: 63016, message: 'Outside window' }), { status: 400 }));
      await assert.rejects(refusing.send({ to: '+919876501001', body: 'x' }), (e: WhatsAppSendError) => e.code === '63016' && !e.retryable && !e.message.includes('test-auth-token'));
      const busy = new TwilioWhatsAppSender(config, async () => new Response('{}', { status: 503 }));
      await assert.rejects(busy.send({ to: '+919876501001', body: 'x' }), (e: WhatsAppSendError) => e.retryable);
      const down = new TwilioWhatsAppSender(config, async () => {
        throw new TypeError('fetch failed');
      });
      await assert.rejects(down.send({ to: '+919876501001', body: 'x' }), (e: WhatsAppSendError) => e.retryable && /reached/.test(e.message));
    });
  });

  describe('service', () => {
    let cleanup: (() => Promise<void>) | undefined;
    let ai: FakeAi;
    let twilio: FakeTwilio;
    let conversations: ConversationService;
    let logStore: JsonWhatsAppLogStore;
    let whatsapp: WhatsAppService;
    let clock: Date;

    beforeEach(async () => {
      await cleanup?.();
      const temp = await makeTempDir();
      cleanup = temp.cleanup;
      const store = new JsonFileStore(testConfig({ runtimeDir: temp.dir }));
      const registry = new AgentRegistry(ERP_AGENTS);
      ai = new FakeAi();
      twilio = new FakeTwilio();
      clock = new Date('2026-12-12T10:00:00.000Z');
      conversations = new ConversationService(
        new JsonConversationStore(store),
        new AiOrchestrator(ai, registry),
        registry,
        new ConversationContacts(new CustomersRepository(store), new LeadsRepository(store)),
        { conversationIdleMs: 30 * 60_000, conversationMaxMessages: 40 },
        () => clock,
      );
      logStore = new JsonWhatsAppLogStore(store);
      whatsapp = new WhatsAppService(config, twilio, logStore, conversations, () => clock, 0);
    });

    after(async () => cleanup?.());

    const say = async (from: string, body: string, sid?: string) => {
      const outcome = await whatsapp.receive(incoming(from, body, sid));
      await whatsapp.drain();
      return outcome;
    };

    it('verifies webhooks: 403 without set-up or with a bad signature', async () => {
      const params = incoming('+919876501001', 'Hi');
      const good = twilioSignature(config.authToken, config.webhookUrl, params);
      assert.deepEqual(whatsapp.verify('incoming', params, good), params);
      assert.equal(await statusOf(Promise.resolve().then(() => whatsapp.verify('incoming', params, 'bad'))), 403);
      assert.equal(await statusOf(Promise.resolve().then(() => whatsapp.verify('status', params, good))), 403);
      const off = new WhatsAppService({ ...config, authToken: '' }, twilio, logStore, conversations, () => clock, 0);
      assert.equal(await statusOf(Promise.resolve().then(() => off.verify('incoming', params, good))), 403);
    });

    it('answers through the agent, links the CRM customer and replies on WhatsApp', async () => {
      assert.equal(await say('+919876501001', 'Can I book a test drive?'), 'accepted');
      assert.equal(ai.requests.length, 1);
      assert.equal(ai.requests[0].tier, 'medium', 'customers get the medium model, whichever agent answers');
      assert.equal(ai.requests[0].tools, undefined, 'no ERP lookups for customers');
      const instructions = ai.requests[0].instructions;
      assert.ok(instructions.includes('You cannot read or change ERP records'));
      assert.ok(instructions.includes('replying on WhatsApp'));
      assert.ok(instructions.includes('customer CUS-0001'));
      assert.ok(!instructions.includes('9876501001'));
      assert.deepEqual(twilio.sent.map((m) => [m.to, m.body, m.statusCallback]), [['+919876501001', FIRST_ANSWER, `${config.webhookUrl}/status`]]);
      assert.ok(instructions.includes("founder's notes"), "the founder's way of advising buyers");

      const [summary] = await whatsapp.list();
      assert.equal(summary.channel, 'whatsapp');
      assert.equal(summary.agentId, 'sales');
      assert.equal(summary.contact, '+919876501001');
      assert.equal(summary.customerId, 'CUS-0001');
      assert.equal(summary.userId, undefined);
      assert.equal(summary.windowOpen, true);
      assert.equal(summary.windowClosesAt, '2026-12-13T10:00:00.000Z');
      const detail = await whatsapp.get(summary.id);
      assert.deepEqual(detail.deliveries.map((d) => [d.direction, d.status, d.messageId]), [
        ['inbound', 'answered', 'MSG-001'],
        ['outbound', 'queued', 'MSG-002'],
      ]);
      // Not visible as anyone's ERP conversation.
      assert.deepEqual(await conversations.list(sales), []);
    });

    it('keeps the conversation going with its history, separately for each number', async () => {
      await say('+919876501001', 'Hello');
      await say('+919876501028', 'Hi there');
      clock = new Date('2026-12-12T15:00:00.000Z');
      await say('+919876501001', 'What did I just say?');
      assert.deepEqual(ai.requests[2].turns, [
        { role: 'user', text: 'Hello' },
        { role: 'assistant', text: FIRST_ANSWER },
        { role: 'user', text: 'What did I just say?' },
      ]);
      const list = await whatsapp.list();
      assert.equal(list.length, 2);
      assert.equal(list.find((c) => c.contact === '+919876501028')?.leadId, 'LEAD-0001');
      assert.equal(list.find((c) => c.contact === '+919876501001')?.messageCount, 4);
    });

    it('starts a new conversation once the 24-hour window has passed', async () => {
      await say('+919876501001', 'Hello');
      clock = new Date('2026-12-13T10:00:01.000Z');
      await say('+919876501001', 'Back again');
      assert.equal(ai.requests[1].turns.length, 1);
      assert.equal(twilio.sent.at(-1)?.body, `${CHANNEL_WELCOME.whatsapp}\n\nanswer 2`, 'back after a day of silence: the welcome again');
      const list = await whatsapp.list();
      assert.deepEqual(list.map((c) => c.status).sort(), ['active', 'expired']);
    });

    it('handles a repeated webhook for the same message only once', async () => {
      const sid = messageSid();
      assert.equal(await say('+919876501001', 'Hello', sid), 'accepted');
      assert.equal(await say('+919876501001', 'Hello', sid), 'duplicate');
      const twice = await Promise.all([whatsapp.receive(incoming('+919876501002', 'Hi', 'SM' + 'd'.repeat(32))), whatsapp.receive(incoming('+919876501002', 'Hi', 'SM' + 'd'.repeat(32)))]);
      await whatsapp.drain();
      assert.deepEqual(twice.sort(), ['accepted', 'duplicate']);
      assert.equal(ai.requests.length, 2);
      assert.equal(twilio.sent.length, 2);
    });

    it('answers messages without text with a notice, without the agent', async () => {
      await whatsapp.receive({ ...incoming('+919876501001', ''), NumMedia: '1', MediaContentType0: 'image/jpeg' });
      await whatsapp.drain();
      assert.equal(ai.requests.length, 0);
      assert.deepEqual(twilio.sent.map((m) => m.body), [NOTICES.unsupported]);
      assert.equal(await say('+919876501001', 'x', 'not-a-sid'), 'ignored');
    });

    it('hands over to staff when asked, stays quiet meanwhile, and resumes', async () => {
      await say('+919876501001', 'Hello');
      await say('+919876501001', 'Can I talk to a person please?');
      await say('+919876501001', 'Anyone there?');
      assert.equal(ai.requests.length, 1);
      assert.deepEqual(twilio.sent.map((m) => m.body), [FIRST_ANSWER, NOTICES.handover]);
      const [conversation] = await whatsapp.list();
      assert.equal(conversation.handover?.reason, 'requested');
      assert.equal(conversation.needsReply, true);
      assert.deepEqual(conversation.lastMessage, { from: 'customer', text: 'Anyone there?', at: clock.toISOString() });

      const replied = await whatsapp.reply(conversation.id, 'Hello, this is Priya from the showroom.', sales);
      assert.equal(twilio.sent.at(-1)?.body, 'Hello, this is Priya from the showroom.');
      assert.deepEqual(replied.messages.at(-1), { id: 'MSG-006', role: 'assistant', author: 'staff', sentBy: sales.id, text: 'Hello, this is Priya from the showroom.', at: clock.toISOString() });
      assert.equal(replied.needsReply, false);
      assert.equal(replied.lastMessage?.from, 'staff');

      await whatsapp.handover(conversation.id, false, sales);
      await say('+919876501001', 'Thanks. One more question');
      assert.equal(ai.requests.length, 2);
      // The agent sees the whole exchange, including the notice and the staff reply.
      assert.deepEqual(ai.requests[1].turns.map((t) => t.text), [
        'Hello',
        FIRST_ANSWER,
        'Can I talk to a person please?',
        NOTICES.handover,
        'Anyone there?',
        'Hello, this is Priya from the showroom.',
        'Thanks. One more question',
      ]);
    });

    it('hands over with a notice when the agent cannot answer', async () => {
      ai.fail = true;
      await say('+919876501001', 'Hello');
      const [conversation] = await whatsapp.list();
      assert.equal(conversation.handover?.reason, 'ai_unavailable');
      assert.equal(conversation.needsReply, true); // the notice is not a reply
      assert.equal(conversation.lastMessage?.from, 'system');
      assert.deepEqual(twilio.sent.map((m) => m.body), [NOTICES.unavailable]);
      const detail = await whatsapp.get(conversation.id);
      assert.deepEqual(detail.messages.map((m) => [m.role, m.author ?? 'agent', m.text]), [
        ['user', 'agent', 'Hello'],
        ['assistant', 'system', NOTICES.unavailable],
      ]);
    });

    it('retries a busy Twilio once, and logs a send that fails', async () => {
      twilio.failures.push(new WhatsAppSendError('busy', true, 429));
      await say('+919876501001', 'Hello');
      assert.equal(twilio.sent.length, 1);
      twilio.failures.push(new WhatsAppSendError('refused', false, 400, '63016'));
      await say('+919876501001', 'Again');
      const [conversation] = await whatsapp.list();
      const outbound = (await whatsapp.get(conversation.id)).deliveries.filter((d) => d.direction === 'outbound');
      assert.deepEqual(outbound.map((d) => [d.status, d.errorCode]), [['queued', undefined], ['failed', '63016']]);
    });

    it('records delivery statuses in order and ignores unknown messages', async () => {
      await say('+919876501001', 'Hello');
      const sent = (await logStore.findByContact('+919876501001')).find((e) => e.direction === 'outbound')!;
      await whatsapp.updateStatus({ MessageSid: sent.sid, MessageStatus: 'read' });
      await whatsapp.updateStatus({ MessageSid: sent.sid, MessageStatus: 'delivered' });
      await whatsapp.updateStatus({ MessageSid: 'SM' + 'e'.repeat(32), MessageStatus: 'failed' });
      assert.equal((await logStore.findByContact('+919876501001')).find((e) => e.sid === sent.sid)?.status, 'read');
      await whatsapp.updateStatus({ MessageSid: sent.sid, MessageStatus: 'failed', ErrorCode: '63024' });
      assert.equal((await logStore.findByContact('+919876501001')).find((e) => e.sid === sent.sid)?.errorCode, '63024');
    });

    it('allows staff free text only inside the 24-hour window; templates any time', async () => {
      await say('+919876501001', 'Hello');
      const [conversation] = await whatsapp.list();
      clock = new Date('2026-12-13T11:00:00.000Z');
      assert.equal(await statusOf(whatsapp.reply(conversation.id, 'Are you still interested?', sales)), 409);
      assert.equal(await statusOf(whatsapp.sendTemplate(conversation.id, 'HX123', [], sales)), 400);
      const detail = await whatsapp.sendTemplate(conversation.id, 'HX' + 'a'.repeat(32), ['Asha', 'Creta'], sales);
      assert.deepEqual(twilio.sent.at(-1), {
        to: '+919876501001',
        contentSid: 'HX' + 'a'.repeat(32),
        contentVariables: { 1: 'Asha', 2: 'Creta' },
        statusCallback: `${config.webhookUrl}/status`,
      });
      assert.equal(detail.windowOpen, false);
      assert.equal(detail.deliveries.at(-1)?.kind, 'template');
      assert.equal(await statusOf(whatsapp.get('CNV-00000000-0000-4000-8000-000000000000')), 404);
    });
  });
});
