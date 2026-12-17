import type { BookingStatus } from './sales';
import type { FuelType } from './inventory';
import type { BaseRecord, IsoDate, IsoDateTime } from './records';

/*
 * Vehicle registration (RTO). A registration belongs to one Sales booking and refers to the booking's customer and
 * vehicle by id; their details are read from those records, never copied. Updates are recorded by hand today; the
 * `source` fields leave room for a future, officially authorised VAHAN integration.
 */

/** Where the application stands with the RTO. */
export type RegistrationStatus = 'preparing' | 'submitted' | 'pending' | 'approved' | 'rejected';

/** What people see: the application status, then the number and RC milestones after approval. */
export type RegistrationStage =
  | 'preparing'
  | 'submitted'
  | 'pending'
  | 'rejected'
  | 'approved'
  | 'number_allotted'
  | 'rc_generated'
  | 'rc_received';

export type RegistrationType = 'permanent' | 'temporary';

/** Who recorded an update: an employee, or (later) the VAHAN integration. */
export type RegistrationSource = 'manual' | 'vahan';

/** Documents and forms needed for the application. */
export type RegistrationDocument =
  | 'form_20'
  | 'form_21'
  | 'form_22'
  | 'invoice'
  | 'insurance'
  | 'identity_proof'
  | 'address_proof'
  | 'pan_or_form_60'
  | 'form_34';

export interface RegistrationChecklistItem {
  key: RegistrationDocument;
  done: boolean;
  doneOn?: IsoDate;
}

/** A remark or objection raised by the RTO. */
export interface RtoRemark {
  id: number;
  recordedOn: IsoDate;
  text: string;
  /** An objection must be resolved before the RTO approves. */
  objection: boolean;
  resolvedOn?: IsoDate;
  source: RegistrationSource;
}

export type RegistrationEventKind = RegistrationStatus | 'fee_paid' | 'number_allotted' | 'rc_generated' | 'rc_received' | 'customer_told';

/** What the customer is told: the number once allotted, the RC once it arrives. */
export type CustomerUpdateKind = 'number' | 'rc';

/** The customer was told; recorded by hand after sending the message. */
export interface CustomerUpdate {
  kind: CustomerUpdateKind;
  on: IsoDate;
  by: string;
}

/** One line of the registration's history. */
export interface RegistrationEvent {
  kind: RegistrationEventKind;
  on: IsoDate;
  note?: string;
  source: RegistrationSource;
  /** Name of the user who recorded it (manual updates). */
  by?: string;
}

export interface Registration extends BaseRecord {
  bookingId: string;
  customerId: string;
  vehicleId: string;
  /** RTO the application goes to, e.g. "MH-12 Pune". */
  rtoOffice: string;
  registrationType: RegistrationType;
  /** Financier when the car is on a loan (adds Form 34 to the checklist). */
  hypothecatedTo?: string;
  insurer?: string;
  policyNumber?: string;
  policyValidFrom?: IsoDate;
  policyValidTo?: IsoDate;
  checklist: RegistrationChecklistItem[];
  status: RegistrationStatus;
  /** VAHAN application number. Unique. */
  applicationNumber?: string;
  submittedOn?: IsoDate;
  /** Day the RTO approved or rejected the application. */
  decidedOn?: IsoDate;
  /** Government fees (road tax and registration fee), whole rupees. */
  feeAmount?: number;
  feePaidOn?: IsoDate;
  feeReceipt?: string;
  /** e.g. "MH12AB1234", stored without spaces. Unique. */
  registrationNumber?: string;
  numberAllottedOn?: IsoDate;
  rcGeneratedOn?: IsoDate;
  rcReceivedOn?: IsoDate;
  remarks: RtoRemark[];
  history: RegistrationEvent[];
  customerUpdates?: CustomerUpdate[];
  /** Last time an authorised integration checked VAHAN (not used until one is set up). */
  vahanCheckedAt?: IsoDateTime;
  notes?: string;
}

export type RegistrationFeeStatus = 'not_recorded' | 'unpaid' | 'paid';

/** GET /api/registrations */
export interface RegistrationView extends Registration {
  stage: RegistrationStage;
  bookingReference: string;
  bookingStatus: BookingStatus;
  customerName: string;
  customerPhone: string;
  model: string;
  variant: string;
  colour: string;
  vin: string;
  checklistDone: number;
  checklistTotal: number;
  feeStatus: RegistrationFeeStatus;
  openObjections: number;
  /** Days since anything last moved; 0 once the RC is received or the booking is cancelled. */
  daysWaiting: number;
  /** No progress for longer than its stage should take. */
  stuck: boolean;
}

/** GET /api/registrations/:id: adds the customer, vehicle, booking and invoice details. */
export interface RegistrationDetail extends RegistrationView {
  customer: { id: string; fullName: string; phone: string; email?: string; address?: string; city?: string };
  vehicle: {
    id: string;
    model: string;
    variant: string;
    colour: string;
    fuelType?: FuelType;
    vin: string;
    engineNumber: string;
    manufacturer?: string;
  };
  booking: { id: string; reference: string; status: BookingStatus; registrationCharges: number };
  invoice?: { id: string; invoiceNumber: string; invoiceDate: IsoDate };
}

/** A booking that can have a registration: allocated or delivered, with a vehicle, and none yet. */
export interface RegistrationCandidate {
  bookingId: string;
  bookingReference: string;
  bookingStatus: BookingStatus;
  customerName: string;
  customerPhone: string;
  model: string;
  variant: string;
  colour: string;
  vin: string;
  /** Collected on the booking; suggested as the fee. */
  registrationCharges: number;
}

/** GET /api/registrations/integration */
export interface RegistrationIntegrationStatus {
  vahan: { connected: boolean; message: string };
}

// ---------------------------------------------------------------- requests

export interface CreateRegistrationRequest {
  bookingId: string;
  rtoOffice: string;
  registrationType?: RegistrationType;
  hypothecatedTo?: string;
  insurer?: string;
  policyNumber?: string;
  policyValidFrom?: IsoDate;
  policyValidTo?: IsoDate;
  feeAmount?: number;
  notes?: string;
}

/** PATCH /api/registrations/:id: details, insurance and fee payment. */
export interface UpdateRegistrationRequest {
  rtoOffice: string;
  registrationType: RegistrationType;
  hypothecatedTo?: string;
  insurer?: string;
  policyNumber?: string;
  policyValidFrom?: IsoDate;
  policyValidTo?: IsoDate;
  feeAmount?: number;
  feePaidOn?: IsoDate;
  feeReceipt?: string;
  notes?: string;
}

/** PATCH /api/registrations/:id/checklist/:key */
export interface ChecklistItemRequest {
  done: boolean;
}

/** POST /api/registrations/:id/customer-updates */
export interface CustomerUpdateRequest {
  kind: CustomerUpdateKind;
}

export interface SubmitRegistrationRequest {
  applicationNumber: string;
  submittedOn: IsoDate;
}

/** The RTO's response: still pending, approved or rejected (a rejection needs a note). */
export interface RegistrationDecisionRequest {
  status: 'pending' | 'approved' | 'rejected';
  on: IsoDate;
  note?: string;
}

export interface AddRemarkRequest {
  recordedOn: IsoDate;
  text: string;
  objection?: boolean;
}

export interface ResolveRemarkRequest {
  resolvedOn: IsoDate;
}

export interface AllotNumberRequest {
  registrationNumber: string;
  allottedOn: IsoDate;
}

export interface RecordRcRequest {
  stage: 'generated' | 'received';
  on: IsoDate;
}
