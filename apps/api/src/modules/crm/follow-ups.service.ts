import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  CompleteFollowUpRequest,
  CompleteFollowUpResponse,
  CreateFollowUpRequest,
  FollowUp,
  FollowUpView,
  UpdateFollowUpRequest,
} from '@erp/shared-types';
import { todayInIndia } from '../../common/dates';
import { assertExists } from '../../common/data/crud.service';
import { ValidationException } from '../../common/validation/validation.exception';
import { EmployeesRepository } from '../employees/employees.repository';
import { assertActiveEmployee } from '../employees/employees.rules';
import {
  assertHasContact,
  assertLeadOpenForActivity,
  assertNotAfter,
  assertNotBefore,
  assertNotCleared,
  byId,
  contactOf,
  leadIdsOf,
} from './crm.rules';
import { CustomersRepository } from './customers.repository';
import { FollowUpsRepository } from './follow-ups.repository';
import type { FollowUpQuery } from './follow-ups.schema';
import { LeadsRepository } from './leads.repository';

/**
 * Follow-ups with leads and customers. Rules:
 * - each follow-up belongs to a lead or a customer that exists (not a lost lead);
 * - new and rescheduled follow-ups cannot be due in the past;
 * - only pending follow-ups can be edited or cancelled; completing one records the outcome;
 * - a task is a follow-up (a planned contact) or a to-do, which needs a title (purpose);
 * - completing a follow-up on a New lead moves the lead to Contacted; completing a to-do does not.
 */
@Injectable()
export class FollowUpsService {
  constructor(
    private readonly followUps: FollowUpsRepository,
    private readonly leads: LeadsRepository,
    private readonly customers: CustomersRepository,
    private readonly employees: EmployeesRepository,
  ) {}

  async list(query: FollowUpQuery = {}): Promise<FollowUpView[]> {
    const [followUps, leads, customers] = await Promise.all([
      this.followUps.findAll(),
      this.leads.findAll(),
      this.customers.findAll(),
    ]);
    const today = todayInIndia();
    const customerLeads = query.customerId ? leadIdsOf(query.customerId, leads) : undefined;

    const rows = followUps.filter((f) => {
      if (query.status && f.status !== query.status) return false;
      if (query.leadId && f.leadId !== query.leadId) return false;
      if (query.assignedToId && f.assignedToId !== query.assignedToId) return false;
      if (customerLeads && f.customerId !== query.customerId && !(f.leadId && customerLeads.has(f.leadId))) return false;
      if (query.when) {
        if (f.status !== 'pending') return false;
        if (query.when === 'overdue' && !(f.dueOn < today)) return false;
        if (query.when === 'today' && f.dueOn !== today) return false;
        if (query.when === 'upcoming' && !(f.dueOn > today)) return false;
      }
      return true;
    });

    // Open work soonest first; finished work most recent first.
    rows.sort((a, b) => {
      if ((a.status === 'pending') !== (b.status === 'pending')) return a.status === 'pending' ? -1 : 1;
      if (a.status === 'pending') return a.dueOn.localeCompare(b.dueOn) || a.id.localeCompare(b.id);
      return (b.completedOn ?? b.dueOn).localeCompare(a.completedOn ?? a.dueOn) || b.id.localeCompare(a.id);
    });

    const leadMap = byId(leads);
    const customerMap = byId(customers);
    return rows.map((f) => ({ ...f, ...contactOf(f, leadMap, customerMap) }));
  }

  async get(id: string): Promise<FollowUp> {
    const followUp = await this.followUps.findById(id);
    if (!followUp) throw new NotFoundException(`Follow-up ${id} was not found`);
    return followUp;
  }

  async create(request: CreateFollowUpRequest): Promise<FollowUp> {
    assertHasContact(request.leadId, request.customerId);
    const kind = request.kind ?? 'follow_up';
    if (kind === 'todo' && !request.purpose?.trim()) throw ValidationException.forField('purpose', 'A to-do needs a title');
    assertNotBefore(request.dueOn, todayInIndia(), 'dueOn', 'A follow-up cannot be due in the past');
    const lead = request.leadId ? await this.leads.findById(request.leadId) : undefined;
    if (request.leadId && !lead) throw ValidationException.forField('leadId', `Lead ${request.leadId} does not exist`);
    assertLeadOpenForActivity(lead);
    await assertExists(this.customers, request.customerId, 'customerId', 'Customer');
    await assertActiveEmployee(this.employees, request.assignedToId, 'assignedToId');
    // A follow-up inherits the lead's executive only while that employee is active.
    const inherited = lead?.assignedToId ? await this.employees.findById(lead.assignedToId) : undefined;

    return this.followUps.create({
      ...request,
      kind,
      assignedToId: request.assignedToId ?? (inherited?.status === 'active' ? inherited.id : undefined),
      status: 'pending',
    });
  }

  async update(id: string, changes: UpdateFollowUpRequest): Promise<FollowUp> {
    assertNotCleared(changes, ['dueOn', 'channel', 'status']);
    const followUp = await this.get(id);
    if (followUp.status === 'completed') {
      throw ValidationException.forField('status', 'A completed follow-up cannot be changed');
    }
    if (followUp.kind === 'todo' && changes.purpose !== undefined && !changes.purpose?.trim()) {
      throw ValidationException.forField('purpose', 'A to-do needs a title');
    }
    if (changes.dueOn !== undefined && changes.dueOn !== followUp.dueOn) {
      assertNotBefore(changes.dueOn, todayInIndia(), 'dueOn', 'A follow-up cannot be due in the past');
    }
    await assertActiveEmployee(this.employees, changes.assignedToId, 'assignedToId', followUp.assignedToId);
    const updated = await this.followUps.update(id, changes as Partial<FollowUp>);
    return updated!;
  }

  async complete(id: string, request: CompleteFollowUpRequest): Promise<CompleteFollowUpResponse> {
    const followUp = await this.get(id);
    if (followUp.status !== 'pending') {
      throw ValidationException.forField('status', `Only pending follow-ups can be completed (this one is ${followUp.status})`);
    }
    const today = todayInIndia();
    assertNotAfter(request.completedOn, today, 'completedOn', 'Completion date cannot be in the future');
    assertNotBefore(request.nextFollowUpOn, today, 'nextFollowUpOn', 'Next follow-up date cannot be in the past');

    const completed = (await this.followUps.update(id, {
      status: 'completed',
      completedOn: request.completedOn ?? today,
      outcome: request.outcome,
    }))!;

    const lead = followUp.leadId ? await this.leads.findById(followUp.leadId) : undefined;
    // Only contact moves a lead on: a to-do (e.g. sending a brochure) does not.
    if (followUp.kind !== 'todo' && lead?.status === 'new') await this.leads.update(lead.id, { status: 'contacted' });

    let next: FollowUp | undefined;
    if (request.nextFollowUpOn) {
      next = await this.followUps.create({
        kind: 'follow_up',
        leadId: followUp.leadId,
        customerId: followUp.customerId,
        dueOn: request.nextFollowUpOn,
        channel: followUp.channel,
        purpose: 'Follow-up',
        assignedToId: followUp.assignedToId,
        status: 'pending',
      });
    }
    return next ? { completed, next } : { completed };
  }

  async remove(id: string): Promise<void> {
    if (!(await this.followUps.delete(id))) throw new NotFoundException(`Follow-up ${id} was not found`);
  }
}
