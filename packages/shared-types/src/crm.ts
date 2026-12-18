import type { BaseRecord, IsoDate } from './records';

/**
 * CRM models: customers, leads (enquiries), follow-ups and test drives.
 * Business rules are documented in docs/architecture.md, "CRM".
 */

export interface Customer extends BaseRecord {
  fullName: string;
  /** 10-digit Indian mobile number, stored without +91 or spaces. Unique: used to spot duplicates. */
  phone: string;
  email?: string;
  /** Street and area. */
  address?: string;
  city?: string;
}

export type LeadSource = 'walk_in' | 'phone' | 'website' | 'oem_portal' | 'referral' | 'whatsapp';

/** new → contacted → interested → converted, or lost at any point before conversion. */
export type LeadStatus = 'new' | 'contacted' | 'interested' | 'converted' | 'lost';

/** A sales enquiry from a prospect, who may or may not already be a customer. */
export interface Lead extends BaseRecord {
  fullName: string;
  /** At least one of phone and email is required. */
  phone?: string;
  email?: string;
  /** Free text, e.g. "Compact SUV ZX AT". */
  modelOfInterest?: string;
  source: LeadSource;
  status: LeadStatus;
  /** Employee id of the sales executive handling the lead. */
  assignedToId?: string;
  enquiryDate: IsoDate;
  /** The customer this enquiry belongs to: an existing customer with the same phone, or the one created on conversion. */
  customerId?: string;
  /** Set when the lead is converted. */
  convertedOn?: IsoDate;
  notes?: string;
}

/** A lead as returned by GET /crm/leads: the record plus its next open follow-up. */
export interface LeadView extends Lead {
  /** Due date of the earliest pending follow-up, if any. */
  nextFollowUpOn?: IsoDate;
}

/** Fields a client may set on a lead. Conversion is a separate action, so convertedOn is never sent. */
export type LeadInput = Omit<Lead, keyof BaseRecord | 'convertedOn'>;

export interface CreateLeadRequest extends LeadInput {
  /** Optional: schedules the first follow-up together with the lead. */
  nextFollowUpOn?: IsoDate;
}

export type UpdateLeadRequest = { [K in keyof LeadInput]?: LeadInput[K] | null };

export interface ConvertLeadRequest {
  /** Link to this customer instead of matching by phone. */
  customerId?: string;
}

export interface ConvertLeadResponse {
  lead: Lead;
  customer: Customer;
  /** False when the lead was linked to an existing customer. */
  customerCreated: boolean;
}

export type FollowUpChannel = 'call' | 'whatsapp' | 'email' | 'visit';

export type FollowUpStatus = 'pending' | 'completed' | 'cancelled';

/** A follow-up is a planned contact; a to-do is something to do for the contact (send a brochure, collect documents). */
export type FollowUpKind = 'follow_up' | 'todo';

/**
 * A task for a lead or customer: a follow-up (planned contact) or a to-do. At least one of leadId and customerId is
 * set.
 */
export interface FollowUp extends BaseRecord {
  /** Absent on older records, which are follow-ups. */
  kind?: FollowUpKind;
  leadId?: string;
  customerId?: string;
  dueOn: IsoDate;
  /** How the contact is made, or for a to-do how it is sent. */
  channel: FollowUpChannel;
  /** What the contact is about; a to-do's title (required for a to-do). */
  purpose?: string;
  assignedToId?: string;
  status: FollowUpStatus;
  completedOn?: IsoDate;
  /** Notes on what happened, recorded on completion. */
  outcome?: string;
  /** Picked up from the contact's WhatsApp messages: kept up to date while pending, so they have one at a time. */
  fromWhatsApp?: boolean;
}

export interface FollowUpView extends FollowUp {
  /** Name of the lead or customer. */
  contactName: string;
  contactPhone?: string;
}

export interface CreateFollowUpRequest {
  /** Defaults to a follow-up. */
  kind?: FollowUpKind;
  leadId?: string;
  customerId?: string;
  dueOn: IsoDate;
  channel: FollowUpChannel;
  purpose?: string;
  assignedToId?: string;
}

/** Only pending follow-ups can be edited; completion uses POST /complete. */
export interface UpdateFollowUpRequest {
  dueOn?: IsoDate;
  channel?: FollowUpChannel;
  purpose?: string | null;
  assignedToId?: string | null;
  status?: 'pending' | 'cancelled';
}

export interface CompleteFollowUpRequest {
  outcome: string;
  /** Defaults to today. */
  completedOn?: IsoDate;
  /** Optional: schedules the next follow-up with the same contact. */
  nextFollowUpOn?: IsoDate;
}

export interface CompleteFollowUpResponse {
  completed: FollowUp;
  next?: FollowUp;
}

export type TestDriveStatus = 'scheduled' | 'completed' | 'cancelled';

/** A test drive of a vehicle from stock. At least one of leadId and customerId is set. */
export interface TestDrive extends BaseRecord {
  leadId?: string;
  customerId?: string;
  vehicleId: string;
  scheduledOn: IsoDate;
  /** 24-hour "HH:MM". */
  scheduledTime: string;
  salesExecutiveId: string;
  status: TestDriveStatus;
  feedback?: string;
  /** 1 (poor) to 5 (excellent). */
  rating?: number;
}

export interface TestDriveView extends TestDrive {
  contactName: string;
  /** e.g. "Compact SUV ZX CNG · Graphite Grey". */
  vehicleLabel: string;
}

export interface CreateTestDriveRequest {
  leadId?: string;
  customerId?: string;
  vehicleId: string;
  scheduledOn: IsoDate;
  scheduledTime: string;
  salesExecutiveId: string;
}

export interface UpdateTestDriveRequest {
  vehicleId?: string;
  scheduledOn?: IsoDate;
  scheduledTime?: string;
  salesExecutiveId?: string;
  status?: TestDriveStatus;
  feedback?: string | null;
  rating?: number | null;
}

/** An employee who can be assigned leads, follow-ups and test drives (GET /crm/sales-executives). */
/**
 * GET /crm/sales-executives: every employee's name, for showing who a record belongs to (any signed-in user).
 * Only `assignable` ones (active, Sales department) are offered when assigning new work.
 */
export interface SalesExecutive {
  id: string;
  fullName: string;
  assignable: boolean;
}

/** GET /crm/summary: counts for the CRM overview. */
export interface CrmSummary {
  /** India date the counts were worked out for. */
  today: IsoDate;
  activeLeads: number;
  leadsByStatus: Record<LeadStatus, number>;
  newLeadsThisMonth: number;
  customers: number;
  followUps: { overdue: number; dueToday: number; upcoming: number };
  testDrives: { today: number; upcoming: number };
}
