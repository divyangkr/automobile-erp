import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  ConvertLeadRequest,
  ConvertLeadResponse,
  CreateLeadRequest,
  FollowUp,
  IsoDate,
  Lead,
  LeadInput,
  LeadView,
} from '@erp/shared-types';
import { todayInIndia } from '../../common/dates';
import { assertExists } from '../../common/data/crud.service';
import { ValidationException } from '../../common/validation/validation.exception';
import { EmployeesRepository } from '../employees/employees.repository';
import { assertActiveEmployee } from '../employees/employees.rules';
import { assertContactMethod, assertNotAfter, INTERESTED_MESSAGE } from './crm.rules';
import { CustomersRepository } from './customers.repository';
import { FollowUpsRepository } from './follow-ups.repository';
import type { LeadQuery } from './leads.schema';
import { BookingsRepository } from '../sales/bookings.repository';
import { QuotationsRepository } from '../sales/quotations.repository';
import { leadOfBooking } from '../sales/sales.calculations';
import { LeadsRepository } from './leads.repository';
import { TestDrivesRepository } from './test-drives.repository';

const CONVERT_MESSAGE = 'Use "Convert to customer" to convert a lead';

/** Earliest pending follow-up date per lead. */
function nextFollowUps(followUps: FollowUp[]): Map<string, IsoDate> {
  const next = new Map<string, IsoDate>();
  for (const followUp of followUps) {
    if (followUp.status !== 'pending' || !followUp.leadId) continue;
    const current = next.get(followUp.leadId);
    if (!current || followUp.dueOn < current) next.set(followUp.leadId, followUp.dueOn);
  }
  return next;
}

function matches(lead: Lead, query: LeadQuery): boolean {
  if (query.status && lead.status !== query.status) return false;
  if (query.source && lead.source !== query.source) return false;
  if (query.customerId && lead.customerId !== query.customerId) return false;
  if (query.assignedToId) {
    if (query.assignedToId === 'unassigned' ? lead.assignedToId : lead.assignedToId !== query.assignedToId) return false;
  }
  if (query.search) {
    const term = query.search.toLowerCase();
    const digits = term.replace(/\D/g, '');
    const fields = [lead.id, lead.fullName, lead.email, lead.modelOfInterest].map((v) => v?.toLowerCase() ?? '');
    const phoneMatch = digits.length >= 3 && (lead.phone ?? '').includes(digits);
    if (!phoneMatch && !fields.some((value) => value.includes(term))) return false;
  }
  return true;
}

/**
 * Leads (enquiries). Rules:
 * - a lead needs a name and a phone or email;
 * - a lead whose phone matches a customer is linked to that customer when created;
 * - "converted" is set only by convert(), and a converted lead keeps that status and its customer, except that one
 *   with no booking (other than cancelled) can be marked lost;
 * - marking a lead lost cancels its pending follow-ups and scheduled test drives;
 * - converted leads are history and cannot be deleted; deleting another lead deletes its follow-ups and test drives.
 */
@Injectable()
export class LeadsService {
  constructor(
    private readonly leads: LeadsRepository,
    private readonly customers: CustomersRepository,
    private readonly followUps: FollowUpsRepository,
    private readonly testDrives: TestDrivesRepository,
    private readonly employees: EmployeesRepository,
    private readonly quotations: QuotationsRepository,
    private readonly bookings: BookingsRepository,
  ) {}

  async list(query: LeadQuery = {}): Promise<LeadView[]> {
    const [leads, followUps] = await Promise.all([this.leads.findAll(), this.followUps.findAll()]);
    const next = nextFollowUps(followUps);
    return leads
      .filter((lead) => matches(lead, query))
      .sort((a, b) => b.enquiryDate.localeCompare(a.enquiryDate) || b.id.localeCompare(a.id))
      .map((lead) => this.toView(lead, next));
  }

  async get(id: string): Promise<LeadView> {
    const lead = await this.getRecord(id);
    return this.toView(lead, nextFollowUps(await this.followUps.findAll()));
  }

  /** The rules for a new lead, without saving it. Returns it linked to the customer with the same phone, if any. */
  async check(input: CreateLeadRequest): Promise<CreateLeadRequest> {
    const { nextFollowUpOn, ...data } = input;
    const today = todayInIndia();
    assertContactMethod(data.phone, data.email);
    if (data.status === 'converted') throw ValidationException.forField('status', CONVERT_MESSAGE);
    if (data.status === 'interested') throw ValidationException.forField('status', INTERESTED_MESSAGE);
    assertNotAfter(data.enquiryDate, today, 'enquiryDate', 'Enquiry date cannot be in the future');
    if (nextFollowUpOn !== undefined && nextFollowUpOn < today) {
      throw ValidationException.forField('nextFollowUpOn', 'Next follow-up date cannot be in the past');
    }
    await this.checkReferences(data);
    await assertActiveEmployee(this.employees, data.assignedToId, 'assignedToId');

    if (!data.customerId && data.phone) {
      data.customerId = (await this.customers.findByPhone(data.phone))?.id;
    }
    return { ...data, ...(nextFollowUpOn ? { nextFollowUpOn } : {}) };
  }

  async create(input: CreateLeadRequest): Promise<LeadView> {
    const { nextFollowUpOn, ...data } = await this.check(input);
    const lead = await this.leads.create(data);
    if (nextFollowUpOn) {
      await this.followUps.create({
        leadId: lead.id,
        dueOn: nextFollowUpOn,
        channel: 'call',
        purpose: 'First follow-up',
        assignedToId: lead.assignedToId,
        status: 'pending',
      });
    }
    return this.get(lead.id);
  }

  async update(id: string, changes: Partial<LeadInput>): Promise<LeadView> {
    const lead = await this.getRecord(id);
    if (changes.status !== undefined && changes.status !== lead.status) {
      if (lead.status === 'converted') {
        // A confirmed lead that never booked (or whose booking was cancelled) can still be lost; its customer stays.
        if (changes.status !== 'lost') throw ValidationException.forField('status', 'A confirmed lead keeps its Confirmed status');
        const leads = await this.leads.findAll();
        const booked = (await this.bookings.findAll()).some((b) => b.status !== 'cancelled' && leadOfBooking(leads, b)?.id === lead.id);
        if (booked) throw ValidationException.forField('status', 'This lead has a booking, so it cannot be marked lost. Cancel the booking first');
      }
      if (changes.status === 'converted') throw ValidationException.forField('status', CONVERT_MESSAGE);
      if (changes.status === 'interested') throw ValidationException.forField('status', INTERESTED_MESSAGE);
    }
    if (lead.status === 'converted' && 'customerId' in changes && changes.customerId !== lead.customerId) {
      throw ValidationException.forField('customerId', 'The customer of a converted lead cannot change');
    }
    const merged = { ...lead, ...changes };
    assertContactMethod(merged.phone, merged.email);
    assertNotAfter(changes.enquiryDate, todayInIndia(), 'enquiryDate', 'Enquiry date cannot be in the future');
    await this.checkReferences(changes);
    await assertActiveEmployee(this.employees, changes.assignedToId, 'assignedToId', lead.assignedToId);

    await this.leads.update(id, changes);
    if (changes.status === 'lost' && lead.status !== 'lost') await this.closeOpenActivity(id);
    return this.get(id);
  }

  async remove(id: string): Promise<void> {
    const lead = await this.getRecord(id);
    if (lead.status === 'converted') {
      throw new ConflictException('Converted leads are kept as customer history and cannot be deleted');
    }
    if ((await this.quotations.findAll()).some((q) => q.leadId === id)) {
      throw new ConflictException('This lead has quotations, so it is kept. Mark it lost instead');
    }
    const [followUps, testDrives] = await Promise.all([this.followUps.findAll(), this.testDrives.findAll()]);
    for (const followUp of followUps.filter((f) => f.leadId === id)) await this.followUps.delete(followUp.id);
    for (const testDrive of testDrives.filter((t) => t.leadId === id)) await this.testDrives.delete(testDrive.id);
    await this.leads.delete(id);
  }

  /**
   * Lead → customer. Uses, in order: the customer given in the request, the customer the lead is
   * already linked to, or a customer with the same phone. Creates a customer only if none of these exist,
   * so converting never makes a duplicate. The lead and its follow-ups and test drives are kept.
   */
  async convert(id: string, request: ConvertLeadRequest): Promise<ConvertLeadResponse> {
    const lead = await this.getRecord(id);
    if (lead.status === 'converted') {
      throw new ConflictException(`Lead ${id} was already converted to customer ${lead.customerId}`);
    }
    if (lead.status === 'lost') {
      throw ValidationException.forField('status', 'A lost lead cannot be converted. Reopen it first');
    }

    const customerId = request.customerId ?? lead.customerId;
    let customer = customerId ? await this.customers.findById(customerId) : undefined;
    if (customerId && !customer) throw ValidationException.forField('customerId', `Customer ${customerId} does not exist`);
    if (!customer && lead.phone) customer = await this.customers.findByPhone(lead.phone);

    let customerCreated = false;
    if (!customer) {
      if (!lead.phone) {
        throw ValidationException.forField('phone', 'Add a phone number to the lead before converting: customers need one');
      }
      customer = await this.customers.create({ fullName: lead.fullName, phone: lead.phone, email: lead.email });
      customerCreated = true;
    }

    const converted = await this.leads.update(id, {
      status: 'converted',
      customerId: customer.id,
      convertedOn: todayInIndia(),
    });
    return { lead: converted!, customer, customerCreated };
  }

  private toView(lead: Lead, next: Map<string, IsoDate>): LeadView {
    const nextFollowUpOn = next.get(lead.id);
    return nextFollowUpOn ? { ...lead, nextFollowUpOn } : lead;
  }

  private async getRecord(id: string): Promise<Lead> {
    const lead = await this.leads.findById(id);
    if (!lead) throw new NotFoundException(`Lead ${id} was not found`);
    return lead;
  }

  private async checkReferences(data: Partial<LeadInput>): Promise<void> {
    await assertExists(this.employees, data.assignedToId, 'assignedToId', 'Employee');
    await assertExists(this.customers, data.customerId, 'customerId', 'Customer');
  }

  private async closeOpenActivity(leadId: string): Promise<void> {
    const [followUps, testDrives] = await Promise.all([this.followUps.findAll(), this.testDrives.findAll()]);
    for (const followUp of followUps.filter((f) => f.leadId === leadId && f.status === 'pending')) {
      await this.followUps.update(followUp.id, { status: 'cancelled' });
    }
    for (const testDrive of testDrives.filter((t) => t.leadId === leadId && t.status === 'scheduled')) {
      await this.testDrives.update(testDrive.id, { status: 'cancelled' });
    }
  }
}
