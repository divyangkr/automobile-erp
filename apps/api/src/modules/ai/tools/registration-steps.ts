import { HttpException, Injectable } from '@nestjs/common';
import { ConflictException } from '@nestjs/common';
import type {
  AiRegistrationRequest,
  AiRegistrationStep,
  AiRegistrationStepRequest,
  AuthUser,
  CustomerUpdateKind,
  RegistrationDocument,
  RegistrationView,
  UpdateRegistrationRequest,
} from '@erp/shared-types';
import { todayInIndia } from '../../../common/dates';
import { validate } from '../../../common/validation/schema';
import { ValidationException } from '../../../common/validation/validation.exception';
import {
  DEFAULT_RTO_OFFICE,
  isValidRegistrationNumber,
  newChecklist,
  normaliseRegistrationNumber,
  REGISTRATION_DOCUMENTS,
  requiredDocuments,
  submissionBlockers,
} from '../../registrations/registrations.calculations';
import {
  allotNumberSchema,
  createRegistrationSchema,
  decisionSchema,
  recordRcSchema,
  submitSchema,
  updateRegistrationSchema,
} from '../../registrations/registrations.schema';
import { RegistrationsService } from '../../registrations/registrations.service';
import { BookingsService } from '../../sales/bookings.service';
import type { PreparedAction } from './action-runner';
import { schemaOf, type ToolField } from './tool-fields';

const STEPS: readonly AiRegistrationStep[] = ['start', 'documents', 'insurance', 'fees_paid', 'submit', 'rto_response', 'number', 'rc_generated', 'rc_received', 'customer_told'];
const MAX_STEPS = 10;

const STEP_LABEL: Record<AiRegistrationStep, string> = {
  start: 'Start the registration',
  documents: 'Tick documents',
  insurance: 'Record the insurance',
  fees_paid: 'Record the fees paid',
  submit: 'Submit to the RTO',
  rto_response: 'Record the RTO response',
  number: 'Record the registration number',
  rc_generated: 'RC generated',
  rc_received: 'RC received',
  customer_told: 'Customer told',
};

/** As on the checklist (apps/web lib/registrations/labels.ts). */
const DOCUMENT_LABEL: Record<RegistrationDocument, string> = {
  form_20: 'Form 20',
  form_21: 'Form 21',
  form_22: 'Form 22',
  invoice: 'Vehicle invoice',
  insurance: 'Insurance policy',
  identity_proof: 'Identity proof',
  address_proof: 'Address proof',
  pan_or_form_60: 'PAN card or Form 60',
  form_34: 'Form 34',
};

/** Stands for the number VAHAN-less submission allots, while later steps are checked. */
const NEXT_FREE = '(next free number)';

interface StepDraft {
  registration: string;
  steps: string;
  documents?: string;
  rtoOffice?: string;
  financier?: string;
  insurer?: string;
  policyNumber?: string;
  policyValidFrom?: string;
  policyValidTo?: string;
  feeAmount?: number;
  feeReceipt?: string;
  applicationNumber?: string;
  rtoStatus?: 'pending' | 'approved' | 'rejected';
  note?: string;
  registrationNumber?: string;
  told?: CustomerUpdateKind;
  on?: string;
}

/** The registration as it will be once the earlier steps on the card are saved. */
type State = RegistrationView;

const rupees = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;
const day = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const plate = (n: string) => (n === NEXT_FREE ? 'the next free number' : n.replace(/^(.{2})(\d{1,2})([A-Z]*)(\d+)$/, '$1 $2 $3 $4'));
const statusText = (s: State) => (s.rcReceivedOn ? 'finished' : s.status === 'pending' ? 'pending with the RTO' : s.status);
const fail = (field: string, message: string): never => {
  throw ValidationException.forField(field, message);
};

/**
 * The registration steps staff take on the RTO screens, for the assistant. One card can hold several steps (e.g.
 * documents, fees, submit): each is checked against the registration as the earlier ones will leave it, and on
 * confirmation they are saved in order through RegistrationsService, so every rule of the screens applies again. A
 * step already made is skipped, so after a failure, confirming again carries on where it stopped. While VAHAN is not
 * connected, submitting also approves the application and gives it the next free number, as on the screens.
 */
@Injectable()
export class RegistrationSteps {
  readonly guidance =
    'List every step the user asked for, in order, in one call (e.g. "documents, fees_paid, submit"); the order of a registration is start, documents, insurance, fees_paid, submit, rc_generated, rc_received, customer_told (rto_response and number only when the RTO answers or a number must change). Use find_registration first to see what is missing. Give only values the user stated; ask for an application, policy or registration number rather than inventing one.';

  readonly fields: Record<string, ToolField> = {
    registration: { description: 'REG-… ID, booking reference (BK/…), registration or application number, or the customer\'s name. When the steps begin with "start": the booking', required: true },
    steps: { description: `Comma-separated, in order: ${STEPS.join(', ')}`, required: true, maxLength: 200 },
    documents: { description: `documents: comma-separated keys (${REGISTRATION_DOCUMENTS.join(', ')}) or "all"; null for all`, maxLength: 300 },
    rtoOffice: { description: `start: RTO office; null for ${DEFAULT_RTO_OFFICE}` },
    financier: { description: 'start: the bank or financier when the car is on a loan; null otherwise' },
    insurer: { description: 'start or insurance: insurance company; null if not given' },
    policyNumber: { description: 'start or insurance: policy number; null if not given', maxLength: 40 },
    policyValidFrom: { description: 'start or insurance: policy start, YYYY-MM-DD; null if not given' },
    policyValidTo: { description: 'start or insurance: policy end, YYYY-MM-DD; null if not given' },
    feeAmount: { description: 'start or fees_paid: government fees, whole rupees; null if not given', amount: true },
    feeReceipt: { description: 'fees_paid: receipt number; null if not given', maxLength: 60 },
    applicationNumber: { description: 'submit: the VAHAN application number', maxLength: 30 },
    rtoStatus: { description: 'rto_response: what the RTO said', values: ['pending', 'approved', 'rejected'] },
    note: { description: 'rto_response: the reason, required for a rejection; null otherwise', maxLength: 500 },
    registrationNumber: { description: 'number: the registration number, e.g. MH 12 AB 1234', maxLength: 16 },
    told: { description: 'customer_told: what the customer was told', values: ['number', 'rc'] },
    on: { description: 'Date it happened, YYYY-MM-DD; null for today' },
  };

  constructor(
    private readonly registrations: RegistrationsService,
    private readonly bookings: BookingsService,
  ) {}

  async prepare(input: unknown): Promise<PreparedAction> {
    const draft = validate(schemaOf<StepDraft>(this.fields), input, 'create');
    const steps = parseSteps(draft.steps);
    const starting = steps[0] === 'start';
    let state = starting ? await this.startState(draft) : await this.find(draft.registration);
    const requests: AiRegistrationStepRequest[] = [];
    const shown: [string, string][] = [];
    const warnings: string[] = [];
    for (const step of steps) {
      const { request, summary, warning } = this.check(step, state, draft);
      requests.push(request);
      shown.push([steps.length > 1 ? `${requests.length}. ${STEP_LABEL[step]}` : STEP_LABEL[step], summary]);
      if (warning) warnings.push(warning);
      state = project(state, request, this.vahanConnected());
    }
    const request: AiRegistrationRequest = { ...(starting ? {} : { registrationId: state.id }), steps: requests };
    return {
      action: 'update_registration',
      title: steps.length > 1 ? `Registration: ${steps.length} steps` : STEP_LABEL[steps[0]],
      request,
      fields: [
        { label: 'Registration', value: starting ? `New · ${state.bookingReference}` : `${state.id} · ${state.bookingReference}` },
        { label: 'Customer', value: state.customerName },
        { label: 'Car', value: `${state.model} ${state.variant} · ${state.colour}` },
        ...shown.map(([label, value]) => ({ label, value })),
      ],
      warnings,
    };
  }

  /** Saves the steps in order as the confirming user, skipping any already made. Returns the registration's ID. */
  async apply(request: AiRegistrationRequest, user: AuthUser): Promise<string> {
    let id = request.registrationId;
    const saved: string[] = [];
    for (const step of request.steps) {
      try {
        if (step.step === 'start') {
          const start = validate(createRegistrationSchema, step.start, 'create');
          const existing = (await this.registrations.list()).find((r) => r.bookingId === start.bookingId);
          id = existing?.id ?? (await this.registrations.create(start, user)).id;
          if (!existing) saved.push(STEP_LABEL.start);
          continue;
        }
        if (!id) throw new ConflictException('Start the registration first');
        const reg = await this.registrations.detail(id);
        if (isDone(reg, step)) continue;
        await this.run(id, reg, step, user);
        saved.push(STEP_LABEL[step.step]);
      } catch (error) {
        if (request.steps.length === 1 || !(error instanceof HttpException)) throw error;
        const done = saved.length > 0 ? `Saved: ${saved.join(', ')}. ` : '';
        throw new ConflictException(`${done}Stopped at "${STEP_LABEL[step.step]}": ${error.message}. Sort that out and confirm again to carry on.`);
      }
    }
    return id!;
  }

  private async run(id: string, reg: State, step: AiRegistrationStepRequest, user: AuthUser): Promise<void> {
    switch (step.step) {
      case 'documents': {
        const keys = step.documents === 'all' ? openDocuments(reg) : (step.documents ?? []);
        for (const key of keys) await this.registrations.setChecklistItem(id, key, true);
        return;
      }
      case 'insurance':
      case 'fees_paid':
        await this.registrations.update(id, validate(updateRegistrationSchema, step.details, 'update'), user);
        return;
      case 'submit':
        await this.registrations.submit(id, validate(submitSchema, step.submit, 'create'), user);
        return;
      case 'rto_response':
        await this.registrations.decide(id, validate(decisionSchema, step.decision, 'create'), user);
        return;
      case 'number':
        await this.registrations.allotNumber(id, validate(allotNumberSchema, step.number, 'create'), user);
        return;
      case 'rc_generated':
      case 'rc_received':
        await this.registrations.recordRc(id, validate(recordRcSchema, step.rc, 'create'), user);
        return;
      case 'customer_told':
        await this.registrations.recordCustomerUpdate(id, step.told!, user);
        return;
      case 'start':
        return;
    }
  }

  /** The rules the screens apply, against the registration as it will be at this step. */
  private check(step: AiRegistrationStep, reg: State, draft: StepDraft): { request: AiRegistrationStepRequest; summary: string; warning?: string } {
    const on = draft.on ?? todayInIndia();
    if (on > todayInIndia()) fail('on', 'The date cannot be in the future');
    const editable = reg.status === 'preparing' || reg.status === 'rejected';
    switch (step) {
      case 'start':
        return { request: { step, start: startRequest(reg, draft) }, summary: `${reg.rtoOffice}${reg.policyNumber ? ` · policy ${reg.policyNumber}` : ''}`, warning: reg.policyNumber ? undefined : 'No insurance policy yet: it is needed before submitting.' };
      case 'documents': {
        const open = openDocuments(reg);
        const asked = (draft.documents ?? 'all').trim().toLowerCase();
        if (asked === 'all') {
          if (open.length === 0) fail('documents', 'Every document is already ticked');
          return { request: { step, documents: 'all' }, summary: open.map((k) => DOCUMENT_LABEL[k]).join(', ') };
        }
        const keys = asked.split(/[\s,]+/).filter(Boolean).map((k) => (reg.checklist.some((i) => i.key === k) ? (k as RegistrationDocument) : fail('documents', `"${k}" is not on this checklist. Documents: ${requiredDocuments(reg).join(', ')}`)));
        const todo = keys.filter((k) => open.includes(k));
        if (todo.length === 0) fail('documents', 'Those documents are already ticked');
        const left = open.filter((k) => !todo.includes(k));
        return { request: { step, documents: todo }, summary: `${todo.map((k) => DOCUMENT_LABEL[k]).join(', ')}${left.length ? ` (still missing: ${left.map((k) => DOCUMENT_LABEL[k]).join(', ')})` : ''}` };
      }
      case 'insurance': {
        const details = validate(updateRegistrationSchema, strip({ insurer: draft.insurer, policyNumber: draft.policyNumber, policyValidFrom: draft.policyValidFrom, policyValidTo: draft.policyValidTo }), 'update');
        if (!details.policyNumber && !reg.policyNumber) fail('policyNumber', 'Ask for the policy number');
        if (Object.keys(details).length === 0) fail('policyNumber', 'Give the insurance details to record');
        return { request: { step, details }, summary: [details.insurer, details.policyNumber && `policy ${details.policyNumber}`, range(details.policyValidFrom, details.policyValidTo)].filter(Boolean).join(' · ') };
      }
      case 'fees_paid': {
        const feeAmount = draft.feeAmount ?? reg.feeAmount ?? fail('feeAmount', 'Ask how much was paid in government fees');
        const details: Partial<UpdateRegistrationRequest> = validate(updateRegistrationSchema, strip({ feeAmount, feePaidOn: on, feeReceipt: draft.feeReceipt }), 'update');
        return { request: { step, details }, summary: `${rupees(feeAmount)} on ${day(on)}${draft.feeReceipt ? ` · receipt ${draft.feeReceipt}` : ''}`, warning: draft.feeReceipt ? undefined : 'No fee receipt number: add one if you have it.' };
      }
      case 'submit': {
        if (!editable) fail('steps', `${reg.id} is already with the RTO (${statusText(reg)})`);
        const blockers = submissionBlockers(reg);
        if (blockers.length > 0) fail('steps', `Not ready to submit: ${blockers.join('; ')}`);
        const submit = validate(submitSchema, { applicationNumber: draft.applicationNumber ?? fail('applicationNumber', 'Ask for the VAHAN application number'), submittedOn: on }, 'create');
        const auto = !this.vahanConnected();
        return {
          request: { step, submit },
          summary: `Application ${submit.applicationNumber.toUpperCase()} on ${day(on)}`,
          warning: auto ? (reg.registrationNumber ? 'VAHAN is not connected, so it is approved on submission.' : 'VAHAN is not connected, so it is approved on submission and given the next free number.') : undefined,
        };
      }
      case 'rto_response': {
        if (reg.status !== 'submitted' && reg.status !== 'pending') fail('steps', `The RTO response is recorded only for a submitted application; ${reg.id} is ${statusText(reg)}`);
        const decision = validate(decisionSchema, strip({ status: draft.rtoStatus ?? fail('rtoStatus', 'Say whether the RTO approved, rejected or left it pending'), on, note: draft.note }), 'create');
        if (decision.status === 'rejected' && !decision.note) fail('note', 'Ask for the reason the RTO gave');
        if (decision.status === 'approved' && reg.openObjections > 0) fail('rtoStatus', 'Resolve the open RTO objections before recording approval');
        return { request: { step, decision }, summary: `${decision.status[0].toUpperCase()}${decision.status.slice(1)} on ${day(on)}${decision.note ? ` · ${decision.note}` : ''}` };
      }
      case 'number': {
        if (reg.status !== 'approved') fail('steps', 'A registration number is recorded after the RTO approves');
        if (reg.rcGeneratedOn) fail('steps', 'The RC has been generated; the number cannot change');
        const registrationNumber = normaliseRegistrationNumber(draft.registrationNumber ?? fail('registrationNumber', 'Ask for the registration number'));
        if (!isValidRegistrationNumber(registrationNumber)) fail('registrationNumber', 'Enter a number like MH 12 AB 1234 (or 22 BH 1234 AA)');
        const was = reg.registrationNumber;
        return {
          request: { step, number: validate(allotNumberSchema, { registrationNumber, allottedOn: on }, 'create') },
          summary: `${plate(registrationNumber)}${was ? ` (was ${plate(was)})` : ''}`,
          warning: was && was !== NEXT_FREE ? 'The customer will need to be told the new number.' : undefined,
        };
      }
      case 'rc_generated':
      case 'rc_received': {
        const stage = step === 'rc_generated' ? 'generated' : 'received';
        if (!reg.registrationNumber) fail('steps', 'Record the registration number first');
        if (stage === 'generated' && reg.rcGeneratedOn) fail('steps', 'The RC is already recorded as generated');
        if (stage === 'received' && !reg.rcGeneratedOn) fail('steps', 'Record the RC as generated first');
        if (stage === 'received' && reg.rcReceivedOn) fail('steps', 'The RC is already recorded as received');
        return { request: { step, rc: validate(recordRcSchema, { stage, on }, 'create') }, summary: `${day(on)} · ${plate(reg.registrationNumber!)}` };
      }
      case 'customer_told': {
        const told = draft.told ?? fail('told', 'Say whether the customer was told the number or that the RC is ready');
        if (told === 'number' && !reg.registrationNumber) fail('told', 'There is no registration number to tell the customer yet');
        if (told === 'rc' && !reg.rcReceivedOn) fail('told', 'The RC has not been received yet');
        if (reg.customerUpdates?.some((u) => u.kind === told)) fail('told', 'The customer has already been told');
        return { request: { step, told }, summary: told === 'number' ? `Registration number ${plate(reg.registrationNumber!)}` : 'The RC is ready', warning: 'Telling the customer is only recorded: send the message yourself first.' };
      }
    }
  }

  /** A registration not saved yet, for checking the steps after "start". */
  private async startState(draft: StepDraft): Promise<State> {
    const wanted = draft.registration.trim().toLowerCase();
    const existing = (await this.registrations.list()).find((r) => [r.bookingId, r.bookingReference].some((v) => v.toLowerCase() === wanted));
    if (existing) fail('registration', `This booking already has a registration (${existing.id}); take its next steps instead`);
    const candidates = await this.registrations.candidates();
    const found = pick(candidates, wanted, (c) => [c.bookingId, c.bookingReference], (c) => c.customerName, (c) => `${c.bookingReference} (${c.customerName}, ${c.model} ${c.variant})`, 'No allocated or delivered booking without a registration matches');
    const booking = await this.bookings.detail(found.bookingId);
    return {
      id: '',
      bookingId: found.bookingId,
      bookingReference: found.bookingReference,
      customerName: found.customerName,
      model: found.model,
      variant: found.variant,
      colour: found.colour,
      rtoOffice: draft.rtoOffice ?? DEFAULT_RTO_OFFICE,
      hypothecatedTo: draft.financier,
      insurer: draft.insurer,
      policyNumber: draft.policyNumber,
      policyValidFrom: draft.policyValidFrom,
      policyValidTo: draft.policyValidTo,
      feeAmount: draft.feeAmount ?? found.registrationCharges,
      checklist: newChecklist(booking.customerDocuments),
      status: 'preparing',
      remarks: [],
      history: [],
      openObjections: 0,
    } as unknown as State;
  }

  /** The one registration meant: by ID, booking, registration or application number, else by the customer's name. */
  private async find(text: string): Promise<State> {
    const found = pick(
      await this.registrations.list(),
      text.trim().toLowerCase(),
      (r) => [r.id, r.bookingId, r.bookingReference, r.applicationNumber ?? '', r.registrationNumber ?? ''],
      (r) => r.customerName,
      (r) => `${r.id} (${r.customerName}, ${r.model} ${r.variant}, ${statusText(r)})`,
      'No registration matches',
    );
    return this.registrations.detail(found.id);
  }

  private vahanConnected(): boolean {
    return this.registrations.integration().vahan.connected;
  }
}

function parseSteps(text: string): AiRegistrationStep[] {
  const steps = text.split(/[\s,]+/).filter(Boolean).map((s) => s.toLowerCase());
  if (steps.length === 0) fail('steps', 'Say which steps to take');
  if (steps.length > MAX_STEPS) fail('steps', `At most ${MAX_STEPS} steps at once`);
  for (const s of steps) if (!STEPS.includes(s as AiRegistrationStep)) fail('steps', `"${s}" is not a step. Steps: ${STEPS.join(', ')}`);
  if (new Set(steps).size !== steps.length) fail('steps', 'Each step once');
  if (steps.indexOf('start') > 0) fail('steps', '"start" can only be the first step');
  return steps as AiRegistrationStep[];
}

function startRequest(reg: State, draft: StepDraft) {
  return validate(
    createRegistrationSchema,
    strip({
      bookingId: reg.bookingId,
      rtoOffice: reg.rtoOffice,
      registrationType: 'permanent',
      hypothecatedTo: draft.financier,
      insurer: draft.insurer,
      policyNumber: draft.policyNumber,
      policyValidFrom: draft.policyValidFrom,
      policyValidTo: draft.policyValidTo,
      feeAmount: draft.feeAmount,
    }),
    'create',
  );
}

const openDocuments = (reg: Pick<State, 'checklist' | 'hypothecatedTo'>): RegistrationDocument[] => {
  const required = new Set(requiredDocuments(reg));
  return reg.checklist.filter((i) => !i.done && required.has(i.key)).map((i) => i.key);
};

/** The registration after a step, as far as the later checks need it. */
function project(reg: State, s: AiRegistrationStepRequest, vahanConnected: boolean): State {
  const on = s.submit?.submittedOn ?? s.decision?.on ?? s.number?.allottedOn ?? s.rc?.on ?? todayInIndia();
  switch (s.step) {
    case 'documents': {
      const keys = s.documents === 'all' ? openDocuments(reg) : (s.documents ?? []);
      return { ...reg, checklist: reg.checklist.map((i) => (keys.includes(i.key) ? { ...i, done: true, doneOn: i.doneOn ?? on } : i)) };
    }
    case 'insurance':
    case 'fees_paid':
      return { ...reg, ...s.details };
    case 'submit':
      return vahanConnected
        ? { ...reg, status: 'submitted', applicationNumber: s.submit!.applicationNumber, submittedOn: on }
        : { ...reg, status: 'approved', applicationNumber: s.submit!.applicationNumber, submittedOn: on, decidedOn: on, registrationNumber: reg.registrationNumber ?? NEXT_FREE };
    case 'rto_response':
      return { ...reg, status: s.decision!.status, decidedOn: on };
    case 'number':
      return { ...reg, registrationNumber: s.number!.registrationNumber };
    case 'rc_generated':
      return { ...reg, rcGeneratedOn: on };
    case 'rc_received':
      return { ...reg, rcReceivedOn: on };
    case 'customer_told':
      return { ...reg, customerUpdates: [...(reg.customerUpdates ?? []), { kind: s.told!, on, by: '' }] };
    case 'start':
      return reg;
  }
}

/** Whether a step's change is already on the registration (it was saved before a later step failed). */
function isDone(reg: State, s: AiRegistrationStepRequest): boolean {
  switch (s.step) {
    case 'documents':
      return s.documents === 'all' ? openDocuments(reg).length === 0 : (s.documents ?? []).every((k) => reg.checklist.find((i) => i.key === k)?.done);
    case 'insurance':
      return Object.entries(s.details ?? {}).every(([k, v]) => reg[k as keyof State] === v);
    case 'fees_paid':
      return Boolean(reg.feePaidOn) && reg.feePaidOn === s.details?.feePaidOn;
    case 'submit':
      return reg.status !== 'preparing' && reg.status !== 'rejected';
    case 'rto_response':
      return reg.status === s.decision?.status;
    case 'number':
      return reg.registrationNumber === s.number?.registrationNumber;
    case 'rc_generated':
      return Boolean(reg.rcGeneratedOn);
    case 'rc_received':
      return Boolean(reg.rcReceivedOn);
    case 'customer_told':
      return Boolean(reg.customerUpdates?.some((u) => u.kind === s.told));
    case 'start':
      return true;
  }
}

/** Exactly one match: on an exact key (registration numbers also without spaces), else on the name. */
function pick<T>(rows: T[], wanted: string, keys: (row: T) => string[], name: (row: T) => string, describe: (row: T) => string, none: string): T {
  const compact = normaliseRegistrationNumber(wanted).toLowerCase();
  let found = rows.filter((r) => keys(r).some((k) => k && (k.toLowerCase() === wanted || k.toLowerCase() === compact)));
  if (found.length === 0) found = rows.filter((r) => name(r).toLowerCase().includes(wanted));
  if (found.length === 1) return found[0];
  if (found.length > 1) fail('registration', `Several match "${wanted}": ${found.map(describe).join('; ')}. Ask which one.`);
  return fail('registration', `${none} "${wanted}". Ask for the booking reference (BK/…), the REG- ID or the customer's full name.`);
}

/** Drops fields left out, so the schemas see only what was given. */
function strip<T extends object>(values: T): T {
  return Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined && v !== null)) as T;
}

function range(from?: string, to?: string): string | undefined {
  if (!from && !to) return undefined;
  return [from && day(from), to && day(to)].filter(Boolean).join(' to ');
}
