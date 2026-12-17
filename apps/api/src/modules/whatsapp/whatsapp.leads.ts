import { Injectable, Logger } from '@nestjs/common';
import type { Customer, Lead, SalesExecutive } from '@erp/shared-types';
import { todayInIndia } from '../../common/dates';
import { CrmOverviewService } from '../crm/crm-overview.service';
import { ACTIVE_LEAD_STATUSES } from '../crm/crm.rules';
import { CustomersRepository } from '../crm/customers.repository';
import { FollowUpsRepository } from '../crm/follow-ups.repository';
import { LeadsRepository } from '../crm/leads.repository';
import { LeadsService } from '../crm/leads.service';
import { maskNumber } from './whatsapp.messages';

const NOTE_LENGTH = 300;

/** The 10-digit mobile number of an Indian WhatsApp number; undefined for other countries. */
export function indianMobile(e164: string): string | undefined {
  return /^\+91([6-9]\d{9})$/.exec(e164)?.[1];
}

/** The WhatsApp profile name when it looks like a name, else a placeholder staff replace later. */
export function enquiryName(profileName: string | undefined, mobile: string): { name: string; placeholder: boolean } {
  const name = (profileName ?? '').replace(/\s+/g, ' ').trim().slice(0, 100);
  return name.length >= 2 && /\p{L}/u.test(name) ? { name, placeholder: false } : { name: `WhatsApp enquiry ${mobile.slice(-4)}`, placeholder: true };
}

/** A new lead is needed when the number is not a customer's and has no open lead. */
export function needsLead(mobile: string, customers: Pick<Customer, 'phone'>[], leads: Pick<Lead, 'phone' | 'status'>[]): boolean {
  return !customers.some((c) => c.phone === mobile) && !leads.some((l) => l.phone === mobile && ACTIVE_LEAD_STATUSES.includes(l.status));
}

/** The assignable sales executive with the fewest open leads (ties: by name); undefined when there is none. */
export function leastBusy(executives: SalesExecutive[], leads: Pick<Lead, 'assignedToId' | 'status'>[]): string | undefined {
  const open = (id: string) => leads.filter((l) => l.assignedToId === id && ACTIVE_LEAD_STATUSES.includes(l.status)).length;
  return executives
    .filter((e) => e.assignable)
    .map((e) => ({ e, open: open(e.id) }))
    .sort((a, b) => a.open - b.open || a.e.fullName.localeCompare(b.e.fullName))[0]?.e.id;
}

/** The name CRM knows a 10-digit mobile number by: a customer first, then the latest lead. */
export function knownName(mobile: string, customers: Pick<Customer, 'phone' | 'fullName'>[], leads: Pick<Lead, 'phone' | 'fullName' | 'enquiryDate'>[]): string | undefined {
  return (
    customers.find((c) => c.phone === mobile)?.fullName ??
    leads.filter((l) => l.phone === mobile).sort((a, b) => b.enquiryDate.localeCompare(a.enquiryDate))[0]?.fullName
  );
}

/**
 * Turns a WhatsApp enquiry from an unknown number into a lead, through CRM's own rules: source WhatsApp, unassigned,
 * given to the sales executive with the fewest open leads, with a follow-up today to reply on WhatsApp. Existing customers and numbers with an open lead are left alone.
 */
@Injectable()
export class WhatsAppEnquiries {
  private readonly logger = new Logger(WhatsAppEnquiries.name);

  constructor(
    private readonly leads: LeadsService,
    private readonly leadRecords: LeadsRepository,
    private readonly customers: CustomersRepository,
    private readonly followUps: FollowUpsRepository,
    private readonly overview: CrmOverviewService,
  ) {}

  /** Names for WhatsApp numbers (E.164) that CRM knows. */
  async namesFor(contacts: (string | undefined)[]): Promise<Map<string, string>> {
    const [customers, leads] = await Promise.all([this.customers.findAll(), this.leadRecords.findAll()]);
    const names = new Map<string, string>();
    for (const contact of contacts) {
      const mobile = contact && indianMobile(contact);
      const name = mobile && knownName(mobile, customers, leads);
      if (contact && name) names.set(contact, name);
    }
    return names;
  }

  /** The new lead's ID, or undefined when none was needed. */
  async ensureLead(contact: string, profileName: string | undefined, firstMessage: string): Promise<string | undefined> {
    const mobile = indianMobile(contact);
    if (!mobile) return undefined;
    const [customers, leads] = await Promise.all([this.customers.findAll(), this.leadRecords.findAll()]);
    if (!needsLead(mobile, customers, leads)) return undefined;

    const { name, placeholder } = enquiryName(profileName, mobile);
    const said = firstMessage.length > NOTE_LENGTH ? `${firstMessage.slice(0, NOTE_LENGTH - 1)}…` : firstMessage;
    const today = todayInIndia();
    const assignedToId = leastBusy(await this.overview.salesExecutives(), leads);
    const lead = await this.leads.create({
      fullName: name,
      phone: mobile,
      source: 'whatsapp',
      status: 'new',
      enquiryDate: today,
      assignedToId,
      notes: [placeholder ? 'Name not known yet: update it.' : 'Name from the WhatsApp profile: check it.', said && `First message: "${said}"`].filter(Boolean).join(' '),
    });
    await this.followUps.create({ leadId: lead.id, dueOn: today, channel: 'whatsapp', purpose: 'Reply to the WhatsApp enquiry', assignedToId, status: 'pending' });
    this.logger.log(`WhatsApp enquiry from ${maskNumber(contact)} added as lead ${lead.id}${assignedToId ? ` for ${assignedToId}` : ''}`);
    return lead.id;
  }
}
