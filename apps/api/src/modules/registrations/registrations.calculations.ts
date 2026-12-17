import type {
  AuthUser,
  Booking,
  CreateRegistrationRequest,
  CustomerDocument,
  IsoDate,
  NewRecord,
  Registration,
  RegistrationChecklistItem,
  RegistrationDocument,
  RegistrationEvent,
  RegistrationEventKind,
  RegistrationFeeStatus,
  RegistrationStage,
  RtoRemark,
} from '@erp/shared-types';
import { daysBetween } from '../../common/dates';
import type { VahanApplicationUpdate } from './vahan/vahan.gateway';

/** Pure rules for vehicle registration (RTO). */

/** Every document on the checklist, in the order shown. Form 34 is needed only for a car on a loan. */
export const REGISTRATION_DOCUMENTS: readonly RegistrationDocument[] = [
  'form_20',
  'form_21',
  'form_22',
  'invoice',
  'insurance',
  'identity_proof',
  'address_proof',
  'pan_or_form_60',
  'form_34',
];

export const DEFAULT_RTO_OFFICE = 'MH-12 Pune';

/** The customer's own papers: they can be collected on the booking, and stay valid if the car changes. */
export const CUSTOMER_DOCUMENTS: readonly CustomerDocument[] = ['identity_proof', 'address_proof', 'pan_or_form_60'];

/** A checklist with nothing ticked except the customer's papers already collected on the booking. */
export function newChecklist(collected: Booking['customerDocuments'] = []): RegistrationChecklistItem[] {
  return REGISTRATION_DOCUMENTS.map((key) => {
    const item = collected.find((d) => d.key === key);
    return item ? { key, done: true, doneOn: item.doneOn } : { key, done: false };
  });
}

/** A registration needs an allocated or delivered booking with a vehicle. */
export function isRegistrable(b: Pick<Booking, 'status' | 'vehicleId'>): boolean {
  return (b.status === 'allocated' || b.status === 'completed') && Boolean(b.vehicleId);
}

export function registrationEvent(kind: RegistrationEventKind, on: IsoDate, user: Pick<AuthUser, 'name'>, note?: string): RegistrationEvent {
  return { kind, on, ...(note ? { note } : {}), source: 'manual', by: user.name };
}

/** A new registration for a booking (see isRegistrable): its customer, vehicle, fees and collected papers. */
export function newRegistration(
  booking: Booking,
  details: Partial<Omit<CreateRegistrationRequest, 'bookingId'>>,
  user: Pick<AuthUser, 'name'>,
  today: IsoDate,
  note: string,
): NewRecord<Registration> {
  return {
    ...details,
    bookingId: booking.id,
    customerId: booking.customerId,
    vehicleId: booking.vehicleId as string,
    rtoOffice: details.rtoOffice ?? DEFAULT_RTO_OFFICE,
    registrationType: details.registrationType ?? 'permanent',
    feeAmount: details.feeAmount ?? booking.registrationCharges,
    checklist: newChecklist(booking.customerDocuments),
    status: 'preparing',
    remarks: [],
    history: [registrationEvent('preparing', today, user, note)],
  };
}

/** Not with the RTO: still being prepared, or rejected and to be submitted again. */
export function isOpenForChanges(reg: Pick<Registration, 'status'>): boolean {
  return reg.status === 'preparing' || reg.status === 'rejected';
}

/** The booking was given another car: the car's own papers must be collected again; the customer's stay. */
export function withVehicle(reg: Pick<Registration, 'checklist'>, vehicleId: string): Pick<Registration, 'vehicleId' | 'checklist'> {
  const keep = new Set<RegistrationDocument>(CUSTOMER_DOCUMENTS);
  return { vehicleId, checklist: reg.checklist.map((i) => (keep.has(i.key) ? i : { key: i.key, done: false })) };
}

/** Days without progress after which a registration counts as stuck: short where the next move is ours. */
const OUR_MOVE_DAYS = 3;
const RTO_MOVE_DAYS = 7;

/** How long since anything moved (a step, a ticked document or a remark), and whether that is too long. */
export function registrationWait(reg: Registration, today: IsoDate): { daysWaiting: number; stuck: boolean } {
  const stage = registrationStage(reg);
  if (stage === 'rc_received') return { daysWaiting: 0, stuck: false };
  const last = [
    ...reg.history.filter((h) => h.kind !== 'customer_told').map((h) => h.on),
    ...reg.checklist.flatMap((i) => (i.doneOn ? [i.doneOn] : [])),
    ...reg.remarks.flatMap((r) => [r.recordedOn, ...(r.resolvedOn ? [r.resolvedOn] : [])]),
  ].reduce((a, b) => (b > a ? b : a), '');
  const daysWaiting = last ? Math.max(daysBetween(last, today), 0) : 0;
  const ours = isOpenForChanges(reg) || stage === 'approved' || openObjections(reg) > 0;
  return { daysWaiting, stuck: daysWaiting > (ours ? OUR_MOVE_DAYS : RTO_MOVE_DAYS) };
}

/** The documents this registration needs. */
export function requiredDocuments(reg: Pick<Registration, 'hypothecatedTo'>): RegistrationDocument[] {
  return REGISTRATION_DOCUMENTS.filter((key) => key !== 'form_34' || Boolean(reg.hypothecatedTo));
}

export function checklistProgress(reg: Pick<Registration, 'hypothecatedTo' | 'checklist'>): { done: number; total: number; missing: RegistrationDocument[] } {
  const required = requiredDocuments(reg);
  const done = new Set(reg.checklist.filter((i) => i.done).map((i) => i.key));
  const missing = required.filter((key) => !done.has(key));
  return { done: required.length - missing.length, total: required.length, missing };
}

export function registrationStage(reg: Registration): RegistrationStage {
  if (reg.status !== 'approved') return reg.status;
  if (reg.rcReceivedOn) return 'rc_received';
  if (reg.rcGeneratedOn) return 'rc_generated';
  if (reg.registrationNumber) return 'number_allotted';
  return 'approved';
}

export function feeStatus(reg: Pick<Registration, 'feeAmount' | 'feePaidOn'>): RegistrationFeeStatus {
  if (reg.feePaidOn) return 'paid';
  return reg.feeAmount === undefined ? 'not_recorded' : 'unpaid';
}

export function openObjections(reg: Pick<Registration, 'remarks'>): number {
  return reg.remarks.filter((r) => r.objection && !r.resolvedOn).length;
}

/** What still stops the application being submitted (empty when ready). */
export function submissionBlockers(reg: Registration): string[] {
  const blockers: string[] = [];
  const { missing } = checklistProgress(reg);
  if (missing.length > 0) blockers.push(`Tick every document on the checklist (${missing.length} left)`);
  if (!reg.policyNumber) blockers.push('Record the insurance policy number');
  return blockers;
}

/**
 * Registration numbers: state code, RTO number, series and number ("MH12AB1234"), or the Bharat series
 * ("22BH1234AA"). Spaces and hyphens are removed and letters upper-cased.
 */
export function normaliseRegistrationNumber(value: string): string {
  return value.replace(/[\s-]/g, '').toUpperCase();
}

const STATE_SERIES = /^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$/;
const BHARAT_SERIES = /^\d{2}BH\d{4}[A-Z]{1,2}$/;

export function isValidRegistrationNumber(normalised: string): boolean {
  return STATE_SERIES.test(normalised) || BHARAT_SERIES.test(normalised);
}

/**
 * The first free number for an RTO office, used while VAHAN is not connected: the office code ("MH-12 Pune" →
 * "MH12"; "MH12" when there is none), then series AA, AB … and 0001 to 9999.
 */
export function nextRegistrationNumber(rtoOffice: string, taken: Set<string>): string {
  const code = /^\s*([A-Za-z]{2})[\s-]*(\d{1,2})\b/.exec(rtoOffice);
  const prefix = code ? `${code[1].toUpperCase()}${code[2].padStart(2, '0')}` : 'MH12';
  const letters = 'ABCDEFGHJKLMNPRSTUVWXYZ';
  for (const first of letters) {
    for (const second of letters) {
      for (let n = 1; n <= 9999; n++) {
        const candidate = `${prefix}${first}${second}${String(n).padStart(4, '0')}`;
        if (!taken.has(candidate)) return candidate;
      }
    }
  }
  throw new Error(`No registration number left for ${prefix}`);
}

/** "MH12AB1234" → "MH 12 AB 1234"; other shapes are returned unchanged. */
export function formatRegistrationNumber(normalised: string): string {
  const m = /^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{4})$/.exec(normalised);
  return m ? [m[1], m[2], m[3], m[4]].filter(Boolean).join(' ') : normalised;
}

export interface RegistrationChanges {
  changes: Partial<Registration>;
  /** True when anything differs from the record. */
  changed: boolean;
}

/**
 * Applies an update from an authorised VAHAN integration: only facts the record does not have yet are taken, never
 * overwriting what an employee recorded; each change is logged with source 'vahan'. Not used until an integration
 * exists (see vahan/vahan.gateway.ts).
 */
export function applyVahanUpdate(reg: Registration, update: VahanApplicationUpdate): RegistrationChanges {
  if (update.applicationNumber !== reg.applicationNumber) return { changes: {}, changed: false };
  const changes: Partial<Registration> = { vahanCheckedAt: update.checkedAt };
  const history: RegistrationEvent[] = [];
  const day = update.checkedAt.slice(0, 10);
  let changed = false;

  if (update.status && update.status !== reg.status && reg.status !== 'preparing' && reg.status !== 'approved') {
    changes.status = update.status;
    if (update.status === 'approved' || update.status === 'rejected') changes.decidedOn = update.statusDate ?? day;
    history.push({ kind: update.status, on: update.statusDate ?? day, source: 'vahan' });
    changed = true;
  }
  const known = new Set(reg.remarks.map((r) => `${r.recordedOn}|${r.text}`));
  const remarks: RtoRemark[] = [...reg.remarks];
  for (const r of update.remarks ?? []) {
    if (known.has(`${r.date}|${r.text}`)) continue;
    remarks.push({ id: nextRemarkId(remarks), recordedOn: r.date, text: r.text, objection: r.objection, source: 'vahan' });
    changed = true;
  }
  if (remarks.length !== reg.remarks.length) changes.remarks = remarks;
  if (update.registrationNumber && !reg.registrationNumber) {
    changes.registrationNumber = normaliseRegistrationNumber(update.registrationNumber);
    changes.numberAllottedOn = update.numberAllottedOn ?? day;
    history.push({ kind: 'number_allotted', on: changes.numberAllottedOn, source: 'vahan' });
    changed = true;
  }
  if (update.feePaidOn && !reg.feePaidOn) {
    changes.feePaidOn = update.feePaidOn;
    if (update.feeReceipt && !reg.feeReceipt) changes.feeReceipt = update.feeReceipt;
    history.push({ kind: 'fee_paid', on: update.feePaidOn, source: 'vahan' });
    changed = true;
  }
  if (update.rcGeneratedOn && !reg.rcGeneratedOn) {
    changes.rcGeneratedOn = update.rcGeneratedOn;
    history.push({ kind: 'rc_generated', on: update.rcGeneratedOn, source: 'vahan' });
    changed = true;
  }
  if (history.length > 0) changes.history = [...reg.history, ...history];
  return { changes, changed };
}

export function nextRemarkId(remarks: RtoRemark[]): number {
  return remarks.reduce((max, r) => Math.max(max, r.id), 0) + 1;
}
