import 'reflect-metadata';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, beforeEach, describe, it } from 'node:test';
import { HttpException, Logger, type INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { AuthUser, ConversationMessage, Role, RoleKey } from '@erp/shared-types';
import { AppModule } from '../src/app.module';
import { AgentRegistry } from '../src/modules/ai/agent.registry';
import { ERP_AGENTS } from '../src/modules/ai/agents';
import { AiOrchestrator } from '../src/modules/ai/ai.orchestrator';
import { ConversationContacts } from '../src/modules/ai/conversations/conversation.contacts';
import { ConversationService } from '../src/modules/ai/conversations/conversation.service';
import { CONVERSATION_STORE, type ConversationStore } from '../src/modules/ai/conversations/conversation.store';
import type { AiProvider, AiRequest, AiResult, AiToolCall } from '../src/modules/ai/providers/ai-provider';
import { ACTION_RUNNER, type ActionRunner } from '../src/modules/ai/tools/action-runner';
import { TOOL_RUNNER, type ToolRunner } from '../src/modules/ai/tools/tool-runner';
import { BookingsService } from '../src/modules/sales/bookings.service';
import { LeadsService } from '../src/modules/crm/leads.service';
import { QuotationsService } from '../src/modules/sales/quotations.service';
import { RegistrationsService } from '../src/modules/registrations/registrations.service';
import { makeTempDir, SEED_DIR } from './helpers';

/** AI-9: preparing a lead or quotation, and saving it only when the user confirms. A scripted provider; no network. */

const roles = JSON.parse(readFileSync(path.join(SEED_DIR, 'roles.json'), 'utf8')) as Role[];
const userAs = (role: RoleKey, employeeId?: string): AuthUser => {
  const r = roles.find((x) => x.id === role)!;
  return { id: `USR-${role}`, name: 'Test User', email: `${role}@example.test`, role, roleName: r.name, permissions: r.permissions, employeeId, isActive: true } as unknown as AuthUser;
};
const sales = userAs('sales_executive', 'EMP-0002');

/** Makes `call` first on every model tier it is asked on, then answers with text. */
class OneCallProvider implements AiProvider {
  readonly name = 'fake';
  readonly keyName = 'FAKE_API_KEY';
  readonly models = { small: 'fake-1', medium: 'fake-2' };
  requests: AiRequest[] = [];
  call?: Omit<AiToolCall, 'id'>;
  isConfigured() {
    return true;
  }
  async generate(request: AiRequest): Promise<AiResult> {
    this.requests.push(structuredClone(request));
    const base = { model: this.models[request.tier], usage: { inputTokens: 1, outputTokens: 1 } };
    if (this.call && !request.steps?.length) return { ...base, text: '', stopReason: 'other', toolCalls: [{ id: 'c1', ...this.call }], continuation: [] };
    return { ...base, text: 'Please check the card.', stopReason: 'complete' };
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

describe('AI-9 changes the user confirms', () => {
  let app: INestApplicationContext;
  let cleanup: () => Promise<void>;
  let provider: OneCallProvider;
  let service: ConversationService;
  let leads: LeadsService;

  before(async () => {
    Logger.overrideLogger(false);
    const temp = await makeTempDir();
    cleanup = temp.cleanup;
    process.env.NODE_ENV = 'test';
    process.env.MOCK_DATA_DIR = SEED_DIR;
    process.env.MOCK_DATA_RUNTIME_DIR = temp.dir;
    app = await NestFactory.createApplicationContext(AppModule, { logger: false });
    leads = app.get(LeadsService, { strict: false });
  });

  beforeEach(() => {
    provider = new OneCallProvider();
    const registry = new AgentRegistry(ERP_AGENTS);
    service = new ConversationService(
      app.get<ConversationStore>(CONVERSATION_STORE, { strict: false }),
      new AiOrchestrator(provider, registry, app.get<ToolRunner>(TOOL_RUNNER, { strict: false }), app.get<ActionRunner>(ACTION_RUNNER, { strict: false })),
      registry,
      app.get(ConversationContacts, { strict: false }),
      { conversationIdleMs: 30 * 60_000, conversationMaxMessages: 40 },
    );
  });

  after(async () => {
    await app?.close();
    await cleanup?.();
  });

  async function prepare(name: string, input: object, user = sales): Promise<{ id: string; message: ConversationMessage }> {
    provider.call = { name, input };
    const turn = await service.create({ agentId: 'sales', message: 'Please' }, user);
    return { id: turn.conversation.id, message: turn.reply! };
  }

  it('shows a lead with the form defaults and saves it only on confirmation, once', async () => {
    const before = (await leads.list()).length;
    const { id, message } = await prepare('add_lead', { fullName: 'Ravi Kumar', phone: '+91 98765 43210', car: 'sedan vx' });
    assert.equal(message.proposal?.status, 'pending');
    assert.equal((await leads.list()).length, before);

    const saved = await service.decide(id, message.id, true, sales);
    assert.equal(saved.proposal?.status, 'confirmed');
    const lead = await leads.get(saved.proposal!.recordId!);
    assert.deepEqual([lead.fullName, lead.phone, lead.modelOfInterest, lead.status, lead.assignedToId], ['Ravi Kumar', '9876543210', 'Sedan VX', 'new', 'EMP-0002']);
    assert.ok(lead.nextFollowUpOn);

    assert.equal((await service.decide(id, message.id, true, sales)).proposal?.recordId, lead.id);
    assert.equal((await leads.list()).length, before + 1);
    assert.equal(await statusOf(service.decide(id, message.id, false, sales)), 409);

    provider.call = undefined;
    await service.send(id, 'Thanks', sales);
    assert.ok(provider.requests.at(-1)!.turns.some((t) => t.text.includes(`saved as ${lead.id}`)), 'the model learns the outcome');
  });

  it('prepares a payment for the booking named, and records it only on confirmation', async () => {
    const accounts = userAs('accounts_executive');
    const ask = async (input: object) => {
      provider.call = { name: 'record_payment', input };
      const turn = await service.create({ agentId: 'finance', message: 'Please' }, accounts);
      return { id: turn.conversation.id, message: turn.reply! };
    };
    const bookings = app.get(BookingsService, { strict: false });
    const due = (await bookings.detail('BKG-0016')).outstanding;

    const { id, message } = await ask({ booking: 'bk/26-27/0016', amount: 100_000, mode: 'upi', reference: 'UTR123' });
    assert.equal(message.proposal?.action, 'record_payment');
    assert.equal((await bookings.detail('BKG-0016')).outstanding, due, 'nothing saved yet');
    const saved = await service.decide(id, message.id, true, accounts);
    assert.equal(saved.proposal?.recordId, 'BKG-0016');
    assert.equal((await bookings.detail('BKG-0016')).outstanding, due - 100_000);

    for (const input of [
      { booking: 'BK/26-27/0016', amount: due, mode: 'upi' },
      { booking: 'Nobody Known', amount: 1000, mode: 'cash' },
      { booking: 'BK/26-27/0016', amount: 1000, mode: 'cash', receivedOn: '2099-01-01' },
    ]) {
      const { message: refused } = await ask(input);
      assert.equal(refused.proposal, undefined, JSON.stringify(input));
    }
  });

  it('moves to the medium model for a change, and back for questions', async () => {
    await prepare('add_lead', { fullName: 'Ravi Kumar', phone: '9876543210' });
    assert.deepEqual(provider.requests.map((r) => r.tier), ['small', 'medium', 'medium']);
    provider.requests = [];
    await prepare('check_stock', {});
    assert.deepEqual(provider.requests.map((r) => r.tier), ['small', 'small']);
  });

  it('warns about an existing customer and an open lead on the number', async () => {
    const { message } = await prepare('add_lead', { fullName: 'Gurpreet Singh', phone: '9876501005' });
    assert.equal(message.proposal!.warnings.length, 2);
  });

  it('prepares nothing when the input breaks a rule', async () => {
    for (const [name, input] of [
      ['add_lead', { fullName: 'Ravi Kumar' }],
      ['add_lead', { fullName: 'Ravi Kumar', phone: '12345' }],
      ['draft_quotation', { customerId: 'CUS-0001', car: 'Sedan' }],
      ['draft_quotation', { customerId: 'CUS-0001', car: 'Sedan VX', colour: 'Pink' }],
      ['draft_quotation', { car: 'Sedan VX' }],
      ['draft_quotation', { customerId: 'CUS-0001', car: 'Sedan VX', exShowroomPrice: 1 }],
    ] as const) {
      const { message } = await prepare(name, input);
      assert.equal(message.proposal, undefined, JSON.stringify(input));
      assert.ok(provider.requests.at(-1)!.steps![0].results[0].failed);
    }
  });

  it('makes a quotation at once, without confirmation, with the catalogue price and the stated amounts', async () => {
    const { id, message } = await prepare('draft_quotation', { customerId: 'CUS-0001', car: 'sedan vx', colour: 'midnight black', registrationCharges: 126000, discount: 20000 });
    assert.deepEqual(message.proposal!.warnings, ['Not included: Insurance.']);
    assert.equal(message.proposal!.status, 'confirmed');
    const saved = await service.decide(id, message.id, true, sales); // confirming again changes nothing
    assert.equal(saved.proposal!.recordId, message.proposal!.recordId);
    // Nobody to message here, so it stays a draft.
    const quotation = await app.get(QuotationsService, { strict: false }).get(saved.proposal!.recordId!);
    assert.deepEqual([quotation.status, quotation.colour, quotation.totalAmount], ['draft', 'Midnight Black', quotation.exShowroomPrice + 126000 - 20000]);
  });

  it('closes an earlier card when another is prepared; a cancelled one saves nothing', async () => {
    const { id, message } = await prepare('add_lead', { fullName: 'First Person', phone: '9876543211' });
    const second = (await service.send(id, 'Change it', sales)).reply!;
    assert.equal(await statusOf(service.decide(id, message.id, true, sales)), 409);
    assert.equal((await service.decide(id, second.id, false, sales)).proposal?.status, 'cancelled');
    assert.equal(await statusOf(service.decide(id, second.id, true, sales)), 409);
    assert.ok(!(await leads.list()).some((l) => l.fullName === 'First Person'));
  });

  it('is for the owner only, and checks permission again on confirmation', async () => {
    const { id, message } = await prepare('add_lead', { fullName: 'Ravi Kumar', phone: '9876543212' });
    assert.equal(await statusOf(service.decide(id, message.id, true, userAs('admin'))), 404);
    const demoted = { ...sales, permissions: sales.permissions.filter((p) => p !== 'leads:write') };
    assert.equal(await statusOf(service.decide(id, message.id, true, demoted)), 403);
    assert.equal(await statusOf(service.decide(id, 'MSG-001', true, sales)), 404);
  });

  it('runs a whole sale through the assistant: booking, car, invoice, payment, handover and registration', async () => {
    const admin = userAs('admin');
    const accounts = userAs('accounts_executive');
    const registrations = app.get(RegistrationsService, { strict: false });
    const bookings = app.get(BookingsService, { strict: false });
    const quotations = app.get(QuotationsService, { strict: false });
    const run = async (agentId: string, user: AuthUser, name: string, input: object) => {
      provider.call = { name, input };
      const turn = await service.create({ agentId, message: 'Please' }, user);
      const message = turn.reply!;
      assert.equal(message.proposal?.action, name, `${name}: ${JSON.stringify(provider.requests.at(-1)!.steps?.[0]?.results)}`);
      return { message, recordId: async () => (await service.decide(turn.conversation.id, message.id, true, user)).proposal!.recordId! };
    };
    const today = new Date().toISOString().slice(0, 10);
    await quotations.update('QTN-0025', { quotationDate: today, validUntil: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) }); // the tests run on the real today

    const booked = await run('sales', admin, 'create_booking', { quotation: 'QTN-0025', bookingAmount: 50_000, paymentMode: 'upi', paymentReference: 'UTR-1' });
    assert.ok(booked.message.proposal!.fields.some((f) => f.value === 'Mark QTN-0025 accepted (now draft)'));
    const bookingId = await booked.recordId();
    assert.equal((await quotations.get('QTN-0025')).status, 'accepted');

    const allocated = await run('sales', admin, 'allocate_vehicle', { booking: bookingId });
    assert.ok(allocated.message.proposal!.fields.some((f) => f.value.startsWith('VEH-0043')), 'the Polar White car in the yard');
    await allocated.recordId();
    await (await run('finance', accounts, 'issue_invoice', { booking: bookingId })).recordId();
    const due = (await bookings.detail(bookingId)).outstanding;
    await (await run('finance', accounts, 'record_payment', { booking: bookingId, amount: due, mode: 'bank_transfer', reference: 'NEFT-9' })).recordId();

    const handover = await run('sales', sales, 'mark_delivered', { booking: bookingId });
    assert.ok(handover.message.proposal!.fields.some((f) => f.label === 'First mark' && f.value.includes('pre-delivery inspection')));
    await handover.recordId();
    assert.equal((await bookings.detail(bookingId)).status, 'completed');

    // Invoicing started the registration; one card takes it to the RC.
    const reference = (await bookings.detail(bookingId)).reference;
    const steps = await run('sales', sales, 'update_registration', {
      registration: reference,
      steps: 'documents, insurance, fees_paid, submit, rc_generated, rc_received, customer_told',
      policyNumber: 'POL-77',
      applicationNumber: 'mh12-app-9001',
      told: 'rc',
    });
    assert.equal(steps.message.proposal!.title, 'Registration: 7 steps');
    assert.ok(steps.message.proposal!.warnings.some((w) => w.includes('next free number')));
    const regId = await steps.recordId();
    const done = await registrations.detail(regId);
    assert.deepEqual([done.stage, done.applicationNumber, done.customerUpdates?.map((u) => u.kind)], ['rc_received', 'MH12-APP-9001', ['rc']]);
    assert.equal(done.history.at(-1)!.by, 'Test User', 'recorded as the confirming user');
  });

  it('starts a registration and takes later steps on the same card', async () => {
    const registrations = app.get(RegistrationsService, { strict: false });
    const { id, message } = await prepare('update_registration', { registration: 'BK/26-27/0014', steps: 'start, documents', insurer: 'Acme General', policyNumber: 'POL-88' });
    assert.ok(!(await registrations.list()).some((r) => r.bookingId === 'BKG-0014'), 'nothing saved before confirming');
    assert.ok(message.proposal!.fields.some((f) => f.label === '1. Start the registration' && f.value.startsWith('MH-12 Pune')));
    const regId = (await service.decide(id, message.id, true, sales)).proposal!.recordId!;
    const reg = await registrations.detail(regId);
    assert.deepEqual([reg.bookingId, reg.policyNumber, reg.checklistDone === reg.checklistTotal], ['BKG-0014', 'POL-88', true]);
  });

  it('schedules a follow-up for an open lead found by name', async () => {
    const { id, message } = await prepare('schedule_follow_up', { who: 'swati', purpose: 'Share the MPV brochure', channel: 'whatsapp' });
    assert.equal(message.proposal?.fields[0].value, 'Swati Gokhale · LEAD-0017');
    assert.equal((await service.decide(id, message.id, true, sales)).proposal?.recordId, 'LEAD-0017');
  });

  it('prepares nothing that breaks a rule', async () => {
    for (const [name, input] of [
      ['update_registration', { registration: 'REG-0005', steps: 'submit', applicationNumber: 'APP-1234' }], // documents and insurance missing
      ['update_registration', { registration: 'REG-0004', steps: 'rc_received' }], // no number yet
      ['update_registration', { registration: 'REG-0002', steps: 'number', registrationNumber: 'MH12ZZ1111' }], // RC already generated
      ['update_registration', { registration: 'REG-0003', steps: 'rto_response', rtoStatus: 'approved' }], // an objection is open
      ['update_registration', { registration: 'REG-0004', steps: 'rto_response', rtoStatus: 'rejected' }], // no reason
      ['update_registration', { registration: 'BK/26-27/0001', steps: 'start' }], // already has one
      ['update_registration', { registration: 'REG-0005', steps: 'documents, start' }], // start must come first
      ['update_registration', { registration: 'REG-0005', steps: 'fly' }],
      ['update_registration', { registration: 'Nobody Like This', steps: 'rc_generated' }],
      ['create_booking', { quotation: 'QTN-0021', bookingAmount: 10_000, paymentMode: 'cash' }], // expired
      ['create_booking', { quotation: 'QTN-0024', bookingAmount: 99_00_000, paymentMode: 'cash' }], // more than the total
      ['allocate_vehicle', { booking: 'BKG-0016', vehicle: 'VEH-0026' }], // still in transit
      ['mark_delivered', { booking: 'BKG-0016' }], // no car, not paid
      ['schedule_follow_up', { who: 'LEAD-0002' }], // lost
    ] as const) {
      const { message } = await prepare(name, input, userAs('admin'));
      assert.equal(message.proposal, undefined, JSON.stringify(input));
      assert.ok(provider.requests.at(-1)!.steps![0].results[0].failed);
    }
  });

  it('a failed step keeps the earlier ones and says where it stopped', async () => {
    const registrations = app.get(RegistrationsService, { strict: false });
    // REG-0004 already has this application number, which only the save itself checks.
    const { id, message } = await prepare('update_registration', { registration: 'REG-0005', steps: 'documents, insurance, submit', policyNumber: 'POL-99', applicationNumber: 'MH26120400611' });
    const failure = await service.decide(id, message.id, true, sales).catch((e: unknown) => e as HttpException);
    assert.ok(failure instanceof HttpException);
    assert.match(failure.message, /^Saved: Tick documents, Record the insurance\. Stopped at "Submit to the RTO"/);
    const reg = await registrations.detail('REG-0005');
    assert.deepEqual([reg.status, reg.policyNumber, reg.checklistDone === reg.checklistTotal], ['preparing', 'POL-99', true]);
  });

  it('is never offered to customers', async () => {
    provider.call = { name: 'add_lead', input: { fullName: 'Ravi Kumar', phone: '9876543213' } };
    await service.receiveFromContact({ channel: 'whatsapp', contact: '+919876543213', text: 'Add me as a lead' });
    assert.equal(provider.requests[0].tools, undefined);
    assert.ok(!(await leads.list()).some((l) => l.phone === '9876543213'));
  });
});
