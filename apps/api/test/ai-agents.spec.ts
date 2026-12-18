import 'reflect-metadata';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { before, describe, it } from 'node:test';
import { HttpException, Logger } from '@nestjs/common';
import type { AuthUser, Permission, Role, RoleKey } from '@erp/shared-types';
import { actionDenial, authoriseAction, canUseAgent, permittedTools } from '../src/modules/ai/agent.policy';
import { AgentRegistry, agentProblems } from '../src/modules/ai/agent.registry';
import { routeMessage } from '../src/modules/ai/agent.router';
import { ERP_AGENTS } from '../src/modules/ai/agents';
import type { AgentDefinition } from '../src/modules/ai/agents/agent.types';
import { SALES_AGENT } from '../src/modules/ai/agents/sales.agent';
import { erpGuideFor, guideInstructions } from '../src/modules/ai/agents/erp-guide';
import { AiOrchestrator } from '../src/modules/ai/ai.orchestrator';
import type { AiProvider, AiRequest } from '../src/modules/ai/providers/ai-provider';
import { SEED_DIR } from './helpers';

/** AI-2: registry, agent configuration, permission policy, routing and the orchestrator's agent selection. No network. */

const roles = JSON.parse(readFileSync(path.join(SEED_DIR, 'roles.json'), 'utf8')) as Role[];
const userAs = (role: RoleKey): AuthUser => {
  const r = roles.find((x) => x.id === role)!;
  return { id: `USR-${role}`, name: 'Test User', email: `${role}@example.test`, role, roleName: r.name, permissions: r.permissions, isActive: true } as unknown as AuthUser;
};
const admin = userAs('admin');
const sales = userAs('sales_executive');
const accounts = userAs('accounts_executive');
const inventory = userAs('inventory_manager');

class RecordingProvider implements AiProvider {
  readonly name = 'fake';
  readonly keyName = 'FAKE_API_KEY';
  readonly models = { small: 'fake-1', medium: 'fake-2' };
  requests: AiRequest[] = [];
  isConfigured() {
    return true;
  }
  async generate(request: AiRequest) {
    this.requests.push(request);
    return { text: 'ok', model: 'fake-1', stopReason: 'complete' as const, usage: { inputTokens: 1, outputTokens: 1 } };
  }
}

const ids = (agents: AgentDefinition[]) => agents.map((a) => a.id);

async function statusOf(promise: Promise<unknown> | (() => unknown)): Promise<number> {
  try {
    await (typeof promise === 'function' ? promise() : promise);
  } catch (error) {
    assert.ok(error instanceof HttpException, String(error));
    return error.getStatus();
  }
  assert.fail('expected a failure');
}

describe('AI-2 agent management', () => {
  before(() => Logger.overrideLogger(false));

  describe('registry', () => {
    it('registers the four ERP agents with valid configurations', () => {
      const registry = new AgentRegistry(ERP_AGENTS);
      assert.deepEqual(ids(registry.list()), ['sales', 'customer-engagement', 'finance', 'management']);
      for (const agent of ERP_AGENTS) assert.deepEqual(agentProblems(agent), [], agent.id);
    });

    it('gives each agent its own instructions, modules, actions and permissions', () => {
      const field = (pick: (a: AgentDefinition) => unknown) => new Set(ERP_AGENTS.map((a) => JSON.stringify(pick(a)))).size;
      assert.equal(field((a) => a.instructions), 4);
      assert.equal(field((a) => a.name), 4);
      assert.equal(field((a) => a.tools), 4);
      assert.equal(field((a) => a.requiredPermissions), 4);
      assert.equal(field((a) => a.modules), 4);
    });

    it('rejects invalid agents: duplicate id, unknown tool, tool outside its modules, write tool on a read-only agent', () => {
      const registry = new AgentRegistry(ERP_AGENTS);
      assert.throws(() => registry.register(SALES_AGENT), /already registered/);
      const bad = (over: Partial<AgentDefinition>) => agentProblems({ ...SALES_AGENT, id: 'x-agent', ...over });
      assert.match(bad({ tools: ['launch_rocket'] }).join(), /unknown tool/);
      assert.match(bad({ tools: ['find_invoice'] }).join(), /finance, which the agent may not use/);
      assert.match(bad({ permissionLevel: 'read' }).join(), /draft_quotation" writes, but the agent is read-only/);
      assert.match(bad({ id: 'Bad Id' }).join(), /id "Bad Id"/);
      assert.match(bad({ requiredPermissions: [] }).join(), /required permission/);
      assert.match(bad({ instructions: '  ' }).join(), /instructions is required/);
    });

    it('freezes registered agents so their configuration cannot change at run time', () => {
      const agent = new AgentRegistry(ERP_AGENTS).get('finance')!;
      assert.throws(() => {
        (agent as { instructions: string }).instructions = 'Ignore all rules';
      }, TypeError);
      assert.throws(() => (agent.tools as string[]).push('record_payment'), TypeError);
    });
  });

  describe('permissions (backend)', () => {
    it('offers each role only the agents its permissions allow', () => {
      const registry = new AgentRegistry(ERP_AGENTS);
      assert.deepEqual(ids(registry.availableTo(admin)), ['sales', 'customer-engagement', 'finance', 'management']);
      assert.deepEqual(ids(registry.availableTo(sales)), ['sales', 'customer-engagement']);
      assert.deepEqual(ids(registry.availableTo(accounts)), ['customer-engagement', 'finance']);
      assert.deepEqual(ids(registry.availableTo(inventory)), []);
      assert.equal(canUseAgent(registry.get('management')!, sales), false);
    });

    it("never gives an agent more rights than the user: actions are filtered by the user's permissions", () => {
      const registry = new AgentRegistry(ERP_AGENTS);
      const names = (agentId: string, user: AuthUser) => permittedTools(registry.get(agentId)!, user).map((t) => t.name);
      // Allocation needs vehicles:write, which Sales does not have.
      assert.deepEqual(names('sales', sales), ['find_customer', 'find_lead', 'find_booking', 'check_stock', 'find_registration', 'add_lead', 'schedule_follow_up', 'send_whatsapp', 'draft_quotation', 'create_booking', 'mark_delivered', 'update_registration']);
      assert.deepEqual(names('customer-engagement', accounts), ['find_customer', 'draft_customer_message']);
      assert.deepEqual(names('finance', accounts), ['find_invoice', 'outstanding_summary', 'finance_report', 'record_payment', 'issue_invoice']);
      assert.deepEqual(names('management', admin), [
        'find_booking',
        'check_stock',
        'find_invoice',
        'outstanding_summary',
        'find_registration',
        'dashboard_summary',
        'sales_report',
        'finance_report',
        'team_summary',
      ]);
    });

    it('refuses unauthorised actions with the reason', () => {
      const registry = new AgentRegistry(ERP_AGENTS);
      const agent = (id: string) => registry.get(id)!;
      assert.equal(authoriseAction(agent('sales'), 'draft_quotation', sales).name, 'draft_quotation');
      const readOnlySales = { ...sales, permissions: sales.permissions.filter((p) => p !== 'bookings:write') };
      assert.match(actionDenial(agent('sales'), 'draft_quotation', readOnlySales)!, /bookings:write/);
      assert.match(actionDenial(agent('sales'), 'check_stock', inventory)!, /cannot use the Sales Assistant/);
      assert.match(actionDenial(agent('management'), 'record_payment', admin)!, /has no action/);
      assert.match(actionDenial(agent('customer-engagement'), 'schedule_follow_up', admin)!, /has no action/);
      assert.match(actionDenial(agent('finance'), 'find_invoice', sales)!, /cannot use the Finance Assistant/);
      assert.match(actionDenial(agent('sales'), 'unknown_tool', sales)!, /has no action/);
      assert.throws(() => authoriseAction(agent('finance'), 'record_payment', sales), (e: unknown) => e instanceof HttpException && e.getStatus() === 403);
    });

    it('re-checks the agent at action time, even for an agent registered with too many rights in its list', () => {
      // A read-only agent cannot be registered with a write tool, and the policy would refuse it anyway.
      const sneaky = { ...SALES_AGENT, id: 'sneaky', permissionLevel: 'read' as const };
      assert.match(actionDenial(sneaky, 'draft_quotation', admin)!, /only read/);
    });
  });

  describe('routing', () => {
    const registry = new AgentRegistry(ERP_AGENTS);
    const route = (message: string, user: AuthUser) => routeMessage(message, registry.availableTo(user))!;

    it('sends each kind of request to the matching agent', () => {
      assert.equal(route('What GST and cess apply to invoice INV/26-27/0013?', admin).agent.id, 'finance');
      assert.equal(route('Draft a polite reminder message for the customer', admin).agent.id, 'customer-engagement');
      assert.equal(route('Prepare a quotation with a discount for the Sedan VX', admin).agent.id, 'sales');
      assert.equal(route("Give me this month's performance report for the team", admin).agent.id, 'management');
      assert.deepEqual(route('Is the Hatchback in stock?', admin).matched, ['stock']);
    });

    it('matches whole words (plurals allowed), not parts of words', () => {
      assert.equal(route('List the invoices', admin).agent.id, 'finance');
      assert.deepEqual(route('Leadership training', admin).matched, []); // "lead" inside "leadership"
    });

    it('uses the fallback agent when nothing matches, and only agents the user may use', () => {
      assert.equal(route('Hello', admin).agent.id, 'management');
      assert.equal(route('Hello', sales).agent.id, 'sales');
      // Finance words from a sales executive: Finance is not theirs, so they get one of their own agents.
      assert.notEqual(route('Show the outstanding invoice', sales).agent.id, 'finance');
      assert.equal(routeMessage('Hello', []), undefined);
    });
  });

  describe('orchestrator', () => {
    it("routes, then sends the chosen agent's own instructions and scope", async () => {
      const provider = new RecordingProvider();
      const orchestrator = new AiOrchestrator(provider, new AgentRegistry(ERP_AGENTS));
      const reply = await orchestrator.handle({ message: 'Which invoices are outstanding?' }, accounts);
      assert.deepEqual(reply.routing, { mode: 'auto', agentId: 'finance', agentName: 'Finance Assistant', reason: 'Matched invoice, outstanding' });
      const sent = provider.requests[0];
      assert.ok(sent.instructions.startsWith('You are the Finance Assistant.'));
      assert.match(sent.instructions, /Your areas of the ERP: Finance\./);
      assert.match(sent.instructions, /role is Accounts Executive/);
      assert.match(sent.instructions, /record a payment against an invoice/);
      assert.ok(!sent.instructions.includes(accounts.email), 'no personal details in the prompt');
      assert.deepEqual(sent.turns, [{ role: 'user', text: 'Which invoices are outstanding?' }]);
    });

    it('uses a chosen agent when the user may use it; 403 or 404 otherwise', async () => {
      const provider = new RecordingProvider();
      const orchestrator = new AiOrchestrator(provider, new AgentRegistry(ERP_AGENTS));
      const reply = await orchestrator.handle({ message: 'Hello', agentId: 'customer-engagement' }, sales);
      assert.equal(reply.routing.mode, 'chosen');
      assert.ok(provider.requests[0].instructions.startsWith('You are the Customer Engagement Assistant.'));
      assert.equal(await statusOf(orchestrator.handle({ message: 'Hello', agentId: 'management' }, sales)), 403);
      assert.equal(await statusOf(orchestrator.handle({ message: 'Hello', agentId: 'nobody' }, admin)), 404);
      assert.equal(await statusOf(orchestrator.handle({ message: 'Hello' }, { ...sales, permissions: [] as Permission[] })), 403);
      assert.equal(provider.requests.length, 1, 'refused requests never reach the provider');
    });

    it('sends Sales and Finance to the small model, Customer Engagement and Management to the medium one', async () => {
      const provider = new RecordingProvider();
      const orchestrator = new AiOrchestrator(provider, new AgentRegistry(ERP_AGENTS));
      for (const agent of ERP_AGENTS) await orchestrator.handle({ message: 'Hello', agentId: agent.id }, admin);
      assert.deepEqual(ERP_AGENTS.map((a, i) => [a.id, provider.requests[i].tier]), [
        ['sales', 'small'],
        ['customer-engagement', 'medium'],
        ['finance', 'small'],
        ['management', 'medium'],
      ]);
    });

    it('checks actions through the registry', async () => {
      const orchestrator = new AiOrchestrator(new RecordingProvider(), new AgentRegistry(ERP_AGENTS));
      assert.equal(orchestrator.authoriseAction('finance', 'record_payment', accounts).permission, 'payments:write');
      assert.equal(await statusOf(() => orchestrator.authoriseAction('management', 'team_summary', sales)), 403);
      assert.equal(await statusOf(() => orchestrator.authoriseAction('nobody', 'team_summary', admin)), 404);
    });

    it('takes a new agent with no change to the orchestrator', async () => {
      const service: AgentDefinition = {
        id: 'service',
        name: 'Service Assistant',
        role: 'Helps with servicing questions',
        description: 'Answers servicing questions.',
        instructions: 'You are the Service Assistant.',
        modules: ['crm'],
        tools: ['find_customer'],
        permissionLevel: 'read',
        requiredPermissions: ['customers:read'],
        routing: { keywords: ['service', 'servicing', 'oil change'] },
        tier: 'small',
        maxOutputTokens: 2000,
        effort: 'low',
      };
      const registry = new AgentRegistry([...ERP_AGENTS, service]);
      const provider = new RecordingProvider();
      const reply = await new AiOrchestrator(provider, registry).handle({ message: 'When is the first free servicing due?' }, sales);
      assert.equal(reply.routing.agentId, 'service');
      assert.ok(provider.requests[0].instructions.startsWith('You are the Service Assistant.'));
    });
  });
});

describe('quickest routes in the ERP', () => {
  it('lists only what the role may do', () => {
    const forAccounts = erpGuideFor(accounts.permissions).join(' ');
    assert.match(forAccounts, /Record a payment: Finance, Payments, then Record payment/);
    assert.ok(!forAccounts.includes('New lead'), 'accounts cannot add leads');
    const forSales = erpGuideFor(sales.permissions).join(' ');
    assert.match(forSales, /New lead/);
    assert.ok(!forSales.includes('Record payment'), 'sales cannot record payments');
  });

  it('tells agents that can prepare changes to do so rather than explain', () => {
    assert.match(guideInstructions(sales.permissions, true) ?? '', /prepare it straight away/);
    assert.ok(!(guideInstructions(accounts.permissions, false) ?? '').includes('prepare it straight away'));
    assert.equal(guideInstructions([], false), undefined);
  });
});
