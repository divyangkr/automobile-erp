import type {
  AddRemarkRequest,
  AllotNumberRequest,
  ChecklistItemRequest,
  CreateRegistrationRequest,
  CustomerUpdateRequest,
  RecordRcRequest,
  RegistrationDecisionRequest,
  RegistrationStage,
  ResolveRemarkRequest,
  SubmitRegistrationRequest,
  UpdateRegistrationRequest,
} from '@erp/shared-types';
import type { Schema } from '../../common/validation/schema';

/** Request schemas for /api/registrations. */

const MAX_FEE = 50_00_000;
const REGISTRATION_TYPES = ['permanent', 'temporary'] as const;

export const createRegistrationSchema: Schema<CreateRegistrationRequest> = {
  bookingId: { type: 'string', label: 'Booking' },
  rtoOffice: { type: 'string', maxLength: 60, label: 'RTO office' },
  registrationType: { type: 'enum', values: REGISTRATION_TYPES, label: 'Registration type', optional: true },
  hypothecatedTo: { type: 'string', maxLength: 100, label: 'Financier', optional: true },
  insurer: { type: 'string', maxLength: 100, optional: true },
  policyNumber: { type: 'string', maxLength: 40, label: 'Policy number', optional: true },
  policyValidFrom: { type: 'string', format: 'date', label: 'Policy start', optional: true },
  policyValidTo: { type: 'string', format: 'date', label: 'Policy end', optional: true },
  feeAmount: { type: 'number', integer: true, min: 0, max: MAX_FEE, label: 'Government fees', optional: true },
  notes: { type: 'string', maxLength: 1000, optional: true },
};

export const updateRegistrationSchema: Schema<UpdateRegistrationRequest> = {
  rtoOffice: { type: 'string', maxLength: 60, label: 'RTO office' },
  registrationType: { type: 'enum', values: REGISTRATION_TYPES, label: 'Registration type' },
  hypothecatedTo: { type: 'string', maxLength: 100, label: 'Financier', optional: true },
  insurer: { type: 'string', maxLength: 100, optional: true },
  policyNumber: { type: 'string', maxLength: 40, label: 'Policy number', optional: true },
  policyValidFrom: { type: 'string', format: 'date', label: 'Policy start', optional: true },
  policyValidTo: { type: 'string', format: 'date', label: 'Policy end', optional: true },
  feeAmount: { type: 'number', integer: true, min: 0, max: MAX_FEE, label: 'Government fees', optional: true },
  feePaidOn: { type: 'string', format: 'date', label: 'Fees paid on', optional: true },
  feeReceipt: { type: 'string', maxLength: 60, label: 'Receipt number', optional: true },
  notes: { type: 'string', maxLength: 1000, optional: true },
};

export const checklistItemSchema: Schema<ChecklistItemRequest> = {
  done: { type: 'boolean' },
};

export const submitSchema: Schema<SubmitRegistrationRequest> = {
  applicationNumber: { type: 'string', minLength: 4, maxLength: 30, label: 'VAHAN application number' },
  submittedOn: { type: 'string', format: 'date', label: 'Submitted on' },
};

export const decisionSchema: Schema<RegistrationDecisionRequest> = {
  status: { type: 'enum', values: ['pending', 'approved', 'rejected'], label: 'RTO status' },
  on: { type: 'string', format: 'date', label: 'Date' },
  note: { type: 'string', maxLength: 500, optional: true },
};

export const addRemarkSchema: Schema<AddRemarkRequest> = {
  recordedOn: { type: 'string', format: 'date', label: 'Date' },
  text: { type: 'string', maxLength: 500, label: 'Remark' },
  objection: { type: 'boolean', optional: true },
};

export const resolveRemarkSchema: Schema<ResolveRemarkRequest> = {
  resolvedOn: { type: 'string', format: 'date', label: 'Resolved on' },
};

export const allotNumberSchema: Schema<AllotNumberRequest> = {
  registrationNumber: { type: 'string', maxLength: 16, label: 'Registration number' },
  allottedOn: { type: 'string', format: 'date', label: 'Allotted on' },
};

export const recordRcSchema: Schema<RecordRcRequest> = {
  stage: { type: 'enum', values: ['generated', 'received'], label: 'RC' },
  on: { type: 'string', format: 'date', label: 'Date' },
};

export const customerUpdateSchema: Schema<CustomerUpdateRequest> = {
  kind: { type: 'enum', values: ['number', 'rc'], label: 'Update' },
};

export interface RegistrationQuery {
  search?: string;
  stage?: RegistrationStage;
  bookingId?: string;
  /** "true": only those with no progress for too long. */
  stuck?: 'true';
}

export const registrationQuerySchema: Schema<RegistrationQuery> = {
  search: { type: 'string', maxLength: 100, optional: true },
  stage: {
    type: 'enum',
    values: ['preparing', 'submitted', 'pending', 'rejected', 'approved', 'number_allotted', 'rc_generated', 'rc_received'],
    optional: true,
  },
  bookingId: { type: 'string', maxLength: 20, optional: true },
  stuck: { type: 'enum', values: ['true'], optional: true },
};
