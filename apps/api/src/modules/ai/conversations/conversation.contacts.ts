import { ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthUser, Permission } from '@erp/shared-types';
import { ValidationException } from '../../../common/validation/validation.exception';
import { ACTIVE_LEAD_STATUSES } from '../../crm/crm.rules';
import { CustomersRepository } from '../../crm/customers.repository';
import { LeadsRepository } from '../../crm/leads.repository';
import { mobileNumbersIn } from './conversation.safety';

export interface ContactLinks {
  customerId?: string;
  leadId?: string;
}

type Caller = Pick<AuthUser, 'permissions'>;
const can = (user: Caller, permission: Permission) => user.permissions.includes(permission);

/**
 * Links a conversation to a CRM customer or lead. Reads CRM through its repositories and never changes it.
 * A link is made only when the user may read that record.
 */
@Injectable()
export class ConversationContacts {
  constructor(
    private readonly customers: CustomersRepository,
    private readonly leads: LeadsRepository,
  ) {}

  /**
   * The links for a new conversation. IDs the user gives are checked (400 when missing, 403 without permission).
   * Without any, a mobile number in the first message links the one customer, or else the one lead, with that number;
   * no match or more than one leaves the conversation unlinked.
   */
  async resolve(given: ContactLinks, firstMessage: string | undefined, user: Caller): Promise<ContactLinks> {
    if (given.customerId || given.leadId) return this.checkGiven(given, user);
    if (!firstMessage) return {};
    const phones = new Set(mobileNumbersIn(firstMessage));
    if (phones.size === 0) return {};

    if (can(user, 'customers:read')) {
      const found = (await this.customers.findAll()).filter((c) => phones.has(c.phone));
      if (found.length === 1) return { customerId: found[0].id };
      if (found.length > 1) return {};
    }
    if (can(user, 'leads:read')) {
      const found = (await this.leads.findAll()).filter((l) => l.phone && phones.has(l.phone));
      if (found.length === 1) {
        const lead = found[0];
        return lead.customerId && can(user, 'customers:read') ? { leadId: lead.id, customerId: lead.customerId } : { leadId: lead.id };
      }
    }
    return {};
  }

  /**
   * The CRM records for a customer's own number (WhatsApp), without a user's permissions: the one customer with this
   * mobile number, else the one lead (with its customer). Several matches, or a number outside India, link nothing.
   * Never creates a record.
   */
  async forPhone(e164: string): Promise<ContactLinks> {
    const match = /^\+91([6-9]\d{9})$/.exec(e164);
    if (!match) return {};
    const phone = match[1];
    const customers = (await this.customers.findAll()).filter((c) => c.phone === phone);
    if (customers.length > 0) return customers.length === 1 ? { customerId: customers[0].id } : {};
    const all = (await this.leads.findAll()).filter((l) => l.phone === phone);
    // An old lost or converted lead does not stop the open one being found.
    const leads = all.length > 1 ? all.filter((l) => ACTIVE_LEAD_STATUSES.includes(l.status)) : all;
    if (leads.length !== 1) return {};
    return leads[0].customerId ? { leadId: leads[0].id, customerId: leads[0].customerId } : { leadId: leads[0].id };
  }

  private async checkGiven(given: ContactLinks, user: Caller): Promise<ContactLinks> {
    const links: ContactLinks = {};
    if (given.customerId) {
      if (!can(user, 'customers:read')) throw new ForbiddenException('You cannot view customers');
      if (!(await this.customers.findById(given.customerId))) {
        throw ValidationException.forField('customerId', `There is no customer ${given.customerId}`);
      }
      links.customerId = given.customerId;
    }
    if (given.leadId) {
      if (!can(user, 'leads:read')) throw new ForbiddenException('You cannot view leads');
      const lead = await this.leads.findById(given.leadId);
      if (!lead) throw ValidationException.forField('leadId', `There is no lead ${given.leadId}`);
      if (links.customerId && lead.customerId && lead.customerId !== links.customerId) {
        throw ValidationException.forField('leadId', `Lead ${lead.id} belongs to another customer`);
      }
      links.leadId = lead.id;
      if (!links.customerId && lead.customerId && can(user, 'customers:read')) links.customerId = lead.customerId;
    }
    return links;
  }
}
