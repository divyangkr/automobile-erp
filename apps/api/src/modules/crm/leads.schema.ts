import type { CreateLeadRequest, LeadInput, LeadSource, LeadStatus } from '@erp/shared-types';
import type { Schema } from '../../common/validation/schema';

export const LEAD_SOURCES: readonly LeadSource[] = ['walk_in', 'phone', 'website', 'oem_portal', 'referral', 'whatsapp'];
export const LEAD_STATUSES: readonly LeadStatus[] = ['new', 'contacted', 'interested', 'converted', 'lost'];

/** Field rules. "At least one of phone and email" and the status rules are checked in LeadsService. */
export const leadSchema: Schema<LeadInput> = {
  fullName: { type: 'string', minLength: 2, maxLength: 100 },
  phone: { type: 'string', format: 'phone', optional: true },
  email: { type: 'string', format: 'email', optional: true },
  modelOfInterest: { type: 'string', label: 'Vehicle of interest', maxLength: 100, optional: true },
  source: { type: 'enum', values: LEAD_SOURCES },
  status: { type: 'enum', values: LEAD_STATUSES },
  assignedToId: { type: 'string', label: 'Sales executive', optional: true },
  enquiryDate: { type: 'string', format: 'date', label: 'Enquiry date' },
  customerId: { type: 'string', label: 'Customer', optional: true },
  notes: { type: 'string', maxLength: 1000, optional: true },
};

export const createLeadSchema: Schema<CreateLeadRequest> = {
  ...leadSchema,
  nextFollowUpOn: { type: 'string', format: 'date', label: 'Next follow-up date', optional: true },
};

export interface LeadQuery {
  search?: string;
  status?: LeadStatus;
  source?: LeadSource;
  /** An employee id, or "unassigned". */
  assignedToId?: string;
  customerId?: string;
}

export const leadQuerySchema: Schema<LeadQuery> = {
  search: { type: 'string', maxLength: 100, optional: true },
  status: { type: 'enum', values: LEAD_STATUSES, optional: true },
  source: { type: 'enum', values: LEAD_SOURCES, optional: true },
  assignedToId: { type: 'string', optional: true },
  customerId: { type: 'string', optional: true },
};

export const convertLeadSchema: Schema<{ customerId?: string }> = {
  customerId: { type: 'string', label: 'Customer', optional: true },
};
