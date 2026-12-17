import type {
  CustomerDocument,
  CustomerUpdateKind,
  RegistrationDetail,
  RegistrationDocument,
  RegistrationEventKind,
  RegistrationFeeStatus,
  RegistrationStage,
  RegistrationType,
  RegistrationView,
} from '@erp/shared-types';
import { plural } from '@/lib/format';
import { config } from '@/lib/config';
import type { BadgeTone } from '@/components/ui/Badge';

export const REGISTRATION_STAGE: Record<RegistrationStage, { label: string; tone: BadgeTone }> = {
  preparing: { label: 'Preparing', tone: 'neutral' },
  submitted: { label: 'Submitted', tone: 'info' },
  pending: { label: 'Pending with RTO', tone: 'warning' },
  rejected: { label: 'Rejected', tone: 'danger' },
  approved: { label: 'Approved', tone: 'info' },
  number_allotted: { label: 'Number allotted', tone: 'info' },
  rc_generated: { label: 'RC generated', tone: 'info' },
  rc_received: { label: 'RC received', tone: 'success' },
};

/** Checklist documents, in order, with a short hint. */
export const REGISTRATION_DOCUMENT: Record<RegistrationDocument, { label: string; hint: string }> = {
  form_20: { label: 'Form 20', hint: 'Application for registration' },
  form_21: { label: 'Form 21', hint: 'Sale certificate' },
  form_22: { label: 'Form 22', hint: 'Roadworthiness certificate' },
  invoice: { label: 'Vehicle invoice', hint: 'Copy of the tax invoice' },
  insurance: { label: 'Insurance policy', hint: 'Valid from the delivery date' },
  identity_proof: { label: 'Identity proof', hint: 'Aadhaar, passport or similar' },
  address_proof: { label: 'Address proof', hint: 'Matching the application' },
  pan_or_form_60: { label: 'PAN card or Form 60', hint: 'Copy' },
  form_34: { label: 'Form 34', hint: 'Hypothecation, signed by the financier' },
};

/** The customer's own papers, which Sales can collect from the day of booking. */
export const CUSTOMER_DOCUMENTS: CustomerDocument[] = ['identity_proof', 'address_proof', 'pan_or_form_60'];

export const REGISTRATION_TYPE: Record<RegistrationType, string> = {
  permanent: 'Permanent',
  temporary: 'Temporary',
};

export const FEE_STATUS: Record<RegistrationFeeStatus, { label: string; tone: BadgeTone }> = {
  not_recorded: { label: 'Not recorded', tone: 'neutral' },
  unpaid: { label: 'Unpaid', tone: 'warning' },
  paid: { label: 'Paid', tone: 'success' },
};

export const REGISTRATION_EVENT: Record<RegistrationEventKind, string> = {
  preparing: 'Started',
  submitted: 'Submitted to the RTO',
  pending: 'Pending with the RTO',
  approved: 'Approved',
  rejected: 'Rejected',
  fee_paid: 'Fees paid',
  number_allotted: 'Number allotted',
  rc_generated: 'RC generated',
  rc_received: 'RC received',
  customer_told: 'Customer told',
};

/** "MH12AB1234" → "MH 12 AB 1234"; Bharat series and other shapes unchanged. */
export function formatPlate(value: string): string {
  const m = /^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{4})$/.exec(value);
  return m ? [m[1], m[2], m[3], m[4]].filter(Boolean).join(' ') : value;
}

/** What the registration is waiting for, e.g. "6 documents" or "RTO response". Nothing once finished. */
export function waitingFor(r: RegistrationView): string | undefined {
  if (r.bookingStatus === 'cancelled' || r.stage === 'rc_received') return undefined;
  if (r.openObjections > 0) return r.openObjections === 1 ? 'objection fixed' : `${r.openObjections} objections fixed`;
  switch (r.stage) {
    case 'preparing':
    case 'rejected': {
      const missing = r.checklist.filter((i) => !i.done && (i.key !== 'form_34' || r.hypothecatedTo));
      if (missing.length === 1) return REGISTRATION_DOCUMENT[missing[0].key].label;
      if (missing.length > 1) return plural(missing.length, 'document');
      return r.policyNumber ? 'submission' : 'insurance policy';
    }
    case 'submitted':
    case 'pending':
      return 'RTO response';
    case 'approved':
      return 'number';
    case 'number_allotted':
      return 'RC from the RTO';
    default:
      return 'RC delivery';
  }
}

/** The update the customer should have by now and has not been given. */
export function dueCustomerUpdate(r: RegistrationDetail): CustomerUpdateKind | undefined {
  if (r.booking.status === 'cancelled') return undefined;
  const kind = r.rcReceivedOn ? 'rc' : r.registrationNumber ? 'number' : undefined;
  return kind && !r.customerUpdates?.some((u) => u.kind === kind) ? kind : undefined;
}

export function customerMessage(r: RegistrationDetail, kind: CustomerUpdateKind): string {
  const car = `${r.vehicle.model} ${r.vehicle.variant}`;
  const plate = formatPlate(r.registrationNumber ?? '');
  const news =
    kind === 'number'
      ? `your ${car} is registered. Its number is ${plate}. We will message you again when the registration certificate (RC) arrives.`
      : `the registration certificate (RC) for your ${car}, ${plate}, has arrived and is ready to collect from our showroom.`;
  return `Dear ${r.customer.fullName}, ${news}\n\n${config.dealershipName}`;
}

/** Opens WhatsApp with the message typed in; the employee checks it and presses send. Undefined without a usable number. */
export function whatsAppLink(phone: string, message: string): string | undefined {
  const digits = phone.replace(/\D/g, '').slice(-10);
  return digits.length === 10 ? `https://wa.me/91${digits}?text=${encodeURIComponent(message)}` : undefined;
}
