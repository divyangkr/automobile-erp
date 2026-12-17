import type { Customer, FollowUp, IsoDate, Lead, LeadStatus, Quotation, TestDrive } from '@erp/shared-types';
import { ValidationException } from '../../common/validation/validation.exception';

/** Small CRM rules shared by the lead, follow-up and test drive services (and the dashboard). */

/** Open enquiries. Converted and lost leads are closed. */
export const ACTIVE_LEAD_STATUSES: readonly LeadStatus[] = ['new', 'contacted', 'interested'];

/** A lead becomes Interested only through a booked test drive or a sent quotation, never by picking it. */
export const INTERESTED_MESSAGE = 'A lead becomes Interested when a test drive is booked or a quotation is sent';

/** New and contacted leads move up to Interested; later statuses are left alone. */
export function becomesInterested(lead: Lead | undefined): lead is Lead {
  return lead?.status === 'new' || lead?.status === 'contacted';
}

/**
 * Leads a test drive or sent quotation makes Interested: the lead it was booked for, and the customer's other
 * New or Contacted enquiries made on or before that date (any model).
 */
export function leadsMadeInterested(leads: Lead[], by: { leadId?: string; customerId?: string; date: IsoDate }): Lead[] {
  return leads.filter(
    (lead) =>
      becomesInterested(lead) &&
      (lead.id === by.leadId || (by.customerId !== undefined && lead.customerId === by.customerId && lead.enquiryDate <= by.date)),
  );
}

/**
 * The status an Interested lead falls back to once what made it Interested is cancelled: it stays Interested while
 * another test drive (scheduled or done) or a quotation given to the customer (not a draft) still counts for it;
 * otherwise Contacted if a follow-up with it was done, else New. Records count for a lead as in
 * `leadsMadeInterested`: its own, or the customer's from on or after the enquiry date.
 */
export function interestFallback(
  lead: Lead,
  data: { drives: TestDrive[]; quotations: Quotation[]; followUps: FollowUp[] },
): LeadStatus {
  const counts = (r: { leadId?: string; customerId?: string }, date: IsoDate) =>
    r.leadId === lead.id || (r.customerId !== undefined && r.customerId === lead.customerId && lead.enquiryDate <= date);
  const interested =
    data.drives.some((t) => t.status !== 'cancelled' && counts(t, t.scheduledOn)) ||
    data.quotations.some((q) => q.status !== 'draft' && counts(q, q.quotationDate));
  if (interested) return 'interested';
  const contacted = data.followUps.some((f) => f.leadId === lead.id && f.status === 'completed' && f.kind !== 'todo');
  return contacted ? 'contacted' : 'new';
}

export function assertContactMethod(phone: string | undefined, email: string | undefined): void {
  if (!phone && !email) {
    throw new ValidationException([
      { field: 'phone', message: 'Enter a phone number or an email address' },
      { field: 'email', message: 'Enter a phone number or an email address' },
    ]);
  }
}

export function assertNotBefore(date: IsoDate | undefined, today: IsoDate, field: string, message: string): void {
  if (date !== undefined && date < today) throw ValidationException.forField(field, message);
}

export function assertNotAfter(date: IsoDate | undefined, today: IsoDate, field: string, message: string): void {
  if (date !== undefined && date > today) throw ValidationException.forField(field, message);
}

/** Every follow-up and test drive belongs to a lead, a customer, or both. */
export function assertHasContact(leadId: string | undefined, customerId: string | undefined): void {
  if (!leadId && !customerId) {
    throw ValidationException.forField('leadId', 'Choose the lead or customer this is for');
  }
}

/** Lost leads are closed: new activity needs the lead reopened first. */
export function assertLeadOpenForActivity(lead: Lead | undefined): void {
  if (lead?.status === 'lost') {
    throw ValidationException.forField('leadId', `Lead ${lead.id} is lost. Reopen it before planning new activity`);
  }
}

/** The name and phone to show for a follow-up or test drive. */
export function contactOf(
  record: { leadId?: string; customerId?: string },
  leads: Map<string, Lead>,
  customers: Map<string, Customer>,
): { contactName: string; contactPhone?: string } {
  const customer = record.customerId ? customers.get(record.customerId) : undefined;
  const lead = record.leadId ? leads.get(record.leadId) : undefined;
  const source = customer ?? lead;
  return { contactName: source?.fullName ?? record.customerId ?? record.leadId ?? 'Unknown', contactPhone: source?.phone };
}

/** Leads of a customer: linked when created (same phone) or on conversion. */
export function leadIdsOf(customerId: string, leads: Lead[]): Set<string> {
  return new Set(leads.filter((lead) => lead.customerId === customerId).map((lead) => lead.id));
}

export function byId<T extends { id: string }>(rows: T[]): Map<string, T> {
  return new Map(rows.map((row) => [row.id, row]));
}

/**
 * Update requests mark every field optional, and the validator turns null into "clear this field".
 * Required fields must not be cleared, so reject that here.
 */
export function assertNotCleared<T extends object>(changes: T, fields: (keyof T & string)[]): void {
  const cleared = fields.filter((field) => field in changes && changes[field] === undefined);
  if (cleared.length > 0) {
    throw new ValidationException(cleared.map((field) => ({ field, message: `${field} cannot be empty` })));
  }
}
