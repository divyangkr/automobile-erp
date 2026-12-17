import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type {
  AddRemarkRequest,
  AllotNumberRequest,
  AuthUser,
  Booking,
  CreateRegistrationRequest,
  Customer,
  CustomerUpdateKind,
  RecordRcRequest,
  Registration,
  RegistrationCandidate,
  RegistrationDecisionRequest,
  RegistrationDetail,
  RegistrationDocument,
  RegistrationIntegrationStatus,
  RegistrationView,
  SubmitRegistrationRequest,
  UpdateRegistrationRequest,
  Vehicle,
  VehicleVariant,
} from '@erp/shared-types';
import { todayInIndia } from '../../common/dates';
import { FieldConflictException, ValidationException } from '../../common/validation/validation.exception';
import { assertNotAfter, assertNotBefore, byId } from '../crm/crm.rules';
import { CustomersRepository } from '../crm/customers.repository';
import { InvoicesRepository } from '../finance/invoices.repository';
import { VariantsRepository } from '../inventory/variants.repository';
import { VehiclesRepository } from '../inventory/vehicles.repository';
import { BookingsRepository } from '../sales/bookings.repository';
import {
  checklistProgress,
  feeStatus,
  isValidRegistrationNumber,
  isRegistrable,
  newRegistration,
  nextRegistrationNumber,
  nextRemarkId,
  normaliseRegistrationNumber,
  openObjections,
  registrationEvent as event,
  registrationStage,
  registrationWait,
  submissionBlockers,
} from './registrations.calculations';
import { RegistrationsRepository } from './registrations.repository';
import type { RegistrationQuery } from './registrations.schema';
import { VAHAN_GATEWAY, type VahanGateway } from './vahan/vahan.gateway';

const FUTURE = 'cannot be in the future';
export const AUTO_APPROVED_NOTE = 'Approved automatically (VAHAN not connected)';
export const AUTO_ALLOTTED_NOTE = 'allotted automatically (VAHAN not connected)';

interface Related {
  bookings: Map<string, Booking>;
  customers: Map<string, Customer>;
  vehicles: Map<string, Vehicle>;
}

/**
 * Vehicle registration (RTO) for Sales bookings. Rules:
 * - one registration per booking, for an allocated or delivered booking with a vehicle; it starts by itself when the
 *   booking is invoiced (InvoicesService), or earlier by hand;
 * - customer and vehicle details come from their own records (only ids are stored);
 * - preparing → submitted (checklist complete, insurance policy recorded, VAHAN application number) → pending →
 *   approved or rejected (a rejected application can be submitted again). While VAHAN is not connected, submitting
 *   approves the application at once (no RTO response to wait for);
 * - after approval: registration number (unique) → RC generated → RC received;
 * - every step is logged in the history with its source; updates are manual until an authorised VAHAN
 *   integration is provided (vahan/vahan.gateway.ts).
 */
@Injectable()
export class RegistrationsService {
  constructor(
    private readonly registrations: RegistrationsRepository,
    private readonly bookings: BookingsRepository,
    private readonly customers: CustomersRepository,
    private readonly vehicles: VehiclesRepository,
    private readonly variants: VariantsRepository,
    private readonly invoices: InvoicesRepository,
    @Inject(VAHAN_GATEWAY) private readonly vahan: VahanGateway,
  ) {}

  // ---------------------------------------------------------------- reading

  integration(): RegistrationIntegrationStatus {
    return { vahan: { ...this.vahan.connection } };
  }

  async list(query: RegistrationQuery = {}): Promise<RegistrationView[]> {
    const [rows, related] = await Promise.all([this.registrations.findAll(), this.related()]);
    const term = query.search?.toLowerCase();
    return rows
      .map((r) => this.view(r, related))
      .filter((v) => (!query.stage || v.stage === query.stage) && (!query.stuck || v.stuck) && (!query.bookingId || v.bookingId === query.bookingId))
      .filter(
        (v) =>
          !term ||
          [v.bookingReference, v.customerName, v.customerPhone, v.vin, v.model, v.applicationNumber, v.registrationNumber, v.rtoOffice].some((s) =>
            s?.toLowerCase().includes(term),
          ),
      )
      .sort((a, b) => b.id.localeCompare(a.id));
  }

  async detail(id: string): Promise<RegistrationDetail> {
    const reg = await this.getRecord(id);
    const related = await this.related();
    const view = this.view(reg, related);
    const booking = related.bookings.get(reg.bookingId);
    const customer = related.customers.get(reg.customerId);
    const vehicle = related.vehicles.get(reg.vehicleId);
    const variant: VehicleVariant | undefined = vehicle ? await this.variants.findById(vehicle.variantId) : undefined;
    const invoice = (await this.invoices.findAll()).find((i) => i.bookingId === reg.bookingId && i.status === 'active');
    return {
      ...view,
      customer: {
        id: reg.customerId,
        fullName: customer?.fullName ?? 'Unknown customer',
        phone: customer?.phone ?? '',
        email: customer?.email,
        address: customer?.address,
        city: customer?.city,
      },
      vehicle: {
        id: reg.vehicleId,
        model: vehicle?.model ?? '',
        variant: vehicle?.variant ?? '',
        colour: vehicle?.colour ?? '',
        fuelType: vehicle?.fuelType,
        vin: vehicle?.vin ?? '',
        engineNumber: vehicle?.engineNumber ?? '',
        manufacturer: variant?.manufacturer,
      },
      booking: {
        id: reg.bookingId,
        reference: booking?.reference ?? reg.bookingId,
        status: booking?.status ?? 'cancelled',
        registrationCharges: booking?.registrationCharges ?? 0,
      },
      invoice: invoice ? { id: invoice.id, invoiceNumber: invoice.invoiceNumber, invoiceDate: invoice.invoiceDate } : undefined,
    };
  }

  /** Bookings that can start a registration: allocated or delivered, with a vehicle, and none yet. */
  async candidates(): Promise<RegistrationCandidate[]> {
    const [rows, related] = await Promise.all([this.registrations.findAll(), this.related()]);
    const taken = new Set(rows.map((r) => r.bookingId));
    return [...related.bookings.values()]
      .filter((b) => isRegistrable(b) && !taken.has(b.id))
      .map((b) => {
        const customer = related.customers.get(b.customerId);
        const vehicle = related.vehicles.get(b.vehicleId ?? '');
        return {
          bookingId: b.id,
          bookingReference: b.reference,
          bookingStatus: b.status,
          customerName: customer?.fullName ?? 'Unknown customer',
          customerPhone: customer?.phone ?? '',
          model: vehicle?.model ?? b.model,
          variant: vehicle?.variant ?? b.variant,
          colour: vehicle?.colour ?? b.colour,
          vin: vehicle?.vin ?? '',
          registrationCharges: b.registrationCharges,
        };
      })
      .sort((a, b) => b.bookingReference.localeCompare(a.bookingReference));
  }

  // ---------------------------------------------------------------- changes

  async create(input: CreateRegistrationRequest, user: AuthUser): Promise<RegistrationDetail> {
    const booking = await this.bookings.findById(input.bookingId);
    if (!booking) throw ValidationException.forField('bookingId', 'Choose a booking');
    if (!isRegistrable(booking)) {
      throw ValidationException.forField('bookingId', 'Only an allocated or delivered booking with a vehicle can be registered');
    }
    const existing = (await this.registrations.findAll()).find((r) => r.bookingId === booking.id);
    if (existing) throw new FieldConflictException('bookingId', `This booking already has a registration (${existing.id})`);
    this.checkPolicyDates(input.policyValidFrom, input.policyValidTo);
    const today = todayInIndia();
    const { bookingId: _, ...details } = input;
    const created = await this.registrations.create(newRegistration(booking, details, user, today, 'Registration started'));
    return this.detail(created.id);
  }

  async update(id: string, changes: Partial<UpdateRegistrationRequest>, user: AuthUser): Promise<RegistrationDetail> {
    const reg = await this.getRecord(id);
    const next = { ...reg, ...changes };
    if (reg.status !== 'preparing' && reg.status !== 'rejected') {
      for (const field of ['rtoOffice', 'registrationType', 'hypothecatedTo'] as const) {
        if (field in changes && changes[field] !== reg[field]) {
          throw ValidationException.forField(field, 'This cannot change once the application is with the RTO');
        }
      }
    }
    this.checkPolicyDates(next.policyValidFrom, next.policyValidTo);
    const today = todayInIndia();
    if (next.feePaidOn) {
      assertNotAfter(next.feePaidOn, today, 'feePaidOn', `Fees paid on ${FUTURE}`);
      if (next.feeAmount === undefined) throw ValidationException.forField('feeAmount', 'Enter the fees paid');
    } else if ('feeReceipt' in changes && changes.feeReceipt) {
      throw ValidationException.forField('feePaidOn', 'Enter the date the fees were paid');
    }
    const history = [...reg.history];
    if (next.feePaidOn && next.feePaidOn !== reg.feePaidOn) history.push(event('fee_paid', next.feePaidOn, user));
    await this.registrations.update(id, { ...changes, history });
    return this.detail(id);
  }

  async setChecklistItem(id: string, key: RegistrationDocument, done: boolean): Promise<RegistrationDetail> {
    const reg = await this.getRecord(id);
    if (!reg.checklist.some((i) => i.key === key)) throw new NotFoundException(`No checklist item ${key}`);
    if (!done && reg.status !== 'preparing' && reg.status !== 'rejected') {
      throw new ConflictException('The application has been submitted; its documents stay ticked');
    }
    const today = todayInIndia();
    const checklist = reg.checklist.map((i) => (i.key === key ? (done ? { key, done, doneOn: i.doneOn ?? today } : { key, done }) : i));
    await this.registrations.update(id, { checklist });
    return this.detail(id);
  }

  async submit(id: string, input: SubmitRegistrationRequest, user: AuthUser): Promise<RegistrationDetail> {
    const reg = await this.getRecord(id);
    if (reg.status !== 'preparing' && reg.status !== 'rejected') {
      throw new ConflictException('Only an application being prepared, or a rejected one, can be submitted');
    }
    const blockers = submissionBlockers(reg);
    if (blockers.length > 0) throw new ConflictException(`Not ready to submit: ${blockers.join('; ')}`);
    const today = todayInIndia();
    assertNotAfter(input.submittedOn, today, 'submittedOn', `Submitted on ${FUTURE}`);
    const applicationNumber = input.applicationNumber.toUpperCase();
    const all = await this.registrations.findAll();
    const clash = all.find((r) => r.id !== id && r.applicationNumber === applicationNumber);
    if (clash) throw new FieldConflictException('applicationNumber', `This application number is on ${clash.id}`);
    const autoApprove = !this.vahan.connection.connected;
    // Without a VAHAN connection there is no RTO response to wait for: the application is approved on submission and
    // given the next free number for its RTO office (it can be corrected until the RC is generated).
    const autoNumber =
      autoApprove && !reg.registrationNumber
        ? nextRegistrationNumber(reg.rtoOffice, new Set(all.flatMap((r) => (r.registrationNumber ? [r.registrationNumber] : []))))
        : undefined;
    await this.registrations.update(id, {
      status: autoApprove ? 'approved' : 'submitted',
      applicationNumber,
      submittedOn: input.submittedOn,
      decidedOn: autoApprove ? input.submittedOn : undefined,
      history: [
        ...reg.history,
        event('submitted', input.submittedOn, user, reg.status === 'rejected' ? 'Submitted again' : undefined),
        ...(autoApprove ? [event('approved', input.submittedOn, user, AUTO_APPROVED_NOTE)] : []),
        ...(autoNumber ? [event('number_allotted', input.submittedOn, user, `${autoNumber}, ${AUTO_ALLOTTED_NOTE}`)] : []),
      ],
      ...(autoNumber ? { registrationNumber: autoNumber, numberAllottedOn: input.submittedOn } : {}),
    });
    return this.detail(id);
  }

  async decide(id: string, input: RegistrationDecisionRequest, user: AuthUser): Promise<RegistrationDetail> {
    const reg = await this.getRecord(id);
    if (reg.status !== 'submitted' && reg.status !== 'pending') {
      throw new ConflictException('Record the RTO response only for a submitted application');
    }
    if (input.status === reg.status) throw ValidationException.forField('status', 'The application already has this status');
    assertNotBefore(input.on, reg.submittedOn as string, 'on', 'The date cannot be before the application was submitted');
    assertNotAfter(input.on, todayInIndia(), 'on', `The date ${FUTURE}`);
    if (input.status === 'rejected' && !input.note) throw ValidationException.forField('note', 'Give the reason for the rejection');
    if (input.status === 'approved' && openObjections(reg) > 0) {
      throw new ConflictException('Resolve the open RTO objections before recording approval');
    }
    await this.registrations.update(id, {
      status: input.status,
      decidedOn: input.status === 'pending' ? undefined : input.on,
      history: [...reg.history, event(input.status, input.on, user, input.note)],
    });
    return this.detail(id);
  }

  async addRemark(id: string, input: AddRemarkRequest): Promise<RegistrationDetail> {
    const reg = await this.getRecord(id);
    if (reg.status === 'preparing') throw new ConflictException('RTO remarks come after the application is submitted');
    assertNotBefore(input.recordedOn, reg.submittedOn as string, 'recordedOn', 'The date cannot be before the application was submitted');
    assertNotAfter(input.recordedOn, todayInIndia(), 'recordedOn', `The date ${FUTURE}`);
    const remarks = [
      ...reg.remarks,
      { id: nextRemarkId(reg.remarks), recordedOn: input.recordedOn, text: input.text, objection: input.objection ?? false, source: 'manual' as const },
    ];
    await this.registrations.update(id, { remarks });
    return this.detail(id);
  }

  async resolveRemark(id: string, remarkId: number, resolvedOn: string): Promise<RegistrationDetail> {
    const reg = await this.getRecord(id);
    const remark = reg.remarks.find((r) => r.id === remarkId);
    if (!remark) throw new NotFoundException(`Remark ${remarkId} not found`);
    if (!remark.objection) throw new ConflictException('Only objections are resolved');
    if (remark.resolvedOn) throw new ConflictException('This objection is already resolved');
    assertNotBefore(resolvedOn, remark.recordedOn, 'resolvedOn', 'The date cannot be before the objection was raised');
    assertNotAfter(resolvedOn, todayInIndia(), 'resolvedOn', `The date ${FUTURE}`);
    await this.registrations.update(id, { remarks: reg.remarks.map((r) => (r.id === remarkId ? { ...r, resolvedOn } : r)) });
    return this.detail(id);
  }

  async allotNumber(id: string, input: AllotNumberRequest, user: AuthUser): Promise<RegistrationDetail> {
    const reg = await this.getRecord(id);
    if (reg.status !== 'approved') throw new ConflictException('A registration number is allotted after the RTO approves');
    if (reg.rcGeneratedOn) throw new ConflictException('The RC has been generated; the number cannot change');
    const registrationNumber = normaliseRegistrationNumber(input.registrationNumber);
    if (!isValidRegistrationNumber(registrationNumber)) {
      throw ValidationException.forField('registrationNumber', 'Enter a number like MH 12 AB 1234 (or 22 BH 1234 AA)');
    }
    const clash = (await this.registrations.findAll()).find((r) => r.id !== id && r.registrationNumber === registrationNumber);
    if (clash) throw new FieldConflictException('registrationNumber', `This number is already on ${clash.id}`);
    assertNotBefore(input.allottedOn, reg.decidedOn as string, 'allottedOn', 'The date cannot be before the approval');
    assertNotAfter(input.allottedOn, todayInIndia(), 'allottedOn', `The date ${FUTURE}`);
    await this.registrations.update(id, {
      registrationNumber,
      numberAllottedOn: input.allottedOn,
      // A corrected number must be told to the customer again.
      customerUpdates: reg.customerUpdates?.filter((u) => u.kind !== 'number'),
      history: [...reg.history, event('number_allotted', input.allottedOn, user, registrationNumber)],
    });
    return this.detail(id);
  }

  async recordRc(id: string, input: RecordRcRequest, user: AuthUser): Promise<RegistrationDetail> {
    const reg = await this.getRecord(id);
    if (!reg.registrationNumber) throw new ConflictException('Record the registration number first');
    const today = todayInIndia();
    assertNotAfter(input.on, today, 'on', `The date ${FUTURE}`);
    if (input.stage === 'generated') {
      if (reg.rcGeneratedOn) throw new ConflictException('The RC is already recorded as generated');
      assertNotBefore(input.on, reg.numberAllottedOn as string, 'on', 'The date cannot be before the number was allotted');
      await this.registrations.update(id, { rcGeneratedOn: input.on, history: [...reg.history, event('rc_generated', input.on, user)] });
    } else {
      if (!reg.rcGeneratedOn) throw new ConflictException('Record the RC as generated first');
      if (reg.rcReceivedOn) throw new ConflictException('The RC is already recorded as received');
      assertNotBefore(input.on, reg.rcGeneratedOn, 'on', 'The date cannot be before the RC was generated');
      await this.registrations.update(id, { rcReceivedOn: input.on, history: [...reg.history, event('rc_received', input.on, user)] });
    }
    return this.detail(id);
  }

  /** Records that the customer was told the number, or that the RC is ready. The message itself is sent by hand. */
  async recordCustomerUpdate(id: string, kind: CustomerUpdateKind, user: AuthUser): Promise<RegistrationDetail> {
    const reg = await this.getRecord(id);
    if (kind === 'number' && !reg.registrationNumber) throw new ConflictException('There is no registration number to tell the customer yet');
    if (kind === 'rc' && !reg.rcReceivedOn) throw new ConflictException('The RC has not been received yet');
    if (reg.customerUpdates?.some((u) => u.kind === kind)) throw new ConflictException('The customer has already been told');
    const today = todayInIndia();
    await this.registrations.update(id, {
      customerUpdates: [...(reg.customerUpdates ?? []), { kind, on: today, by: user.name }],
      history: [...reg.history, event('customer_told', today, user, kind === 'number' ? 'Registration number' : 'RC ready')],
    });
    return this.detail(id);
  }

  async remove(id: string): Promise<void> {
    const reg = await this.getRecord(id);
    if (reg.status !== 'preparing') throw new ConflictException('Only a registration not yet submitted can be deleted');
    await this.registrations.delete(id);
  }

  // ---------------------------------------------------------------- helpers

  private async getRecord(id: string): Promise<Registration> {
    const reg = await this.registrations.findById(id);
    if (!reg) throw new NotFoundException(`Registration ${id} not found`);
    return reg;
  }

  private async related(): Promise<Related> {
    const [bookings, customers, vehicles] = await Promise.all([this.bookings.findAll(), this.customers.findAll(), this.vehicles.findAll()]);
    return { bookings: byId(bookings), customers: byId(customers), vehicles: byId(vehicles) };
  }

  private view(reg: Registration, related: Related): RegistrationView {
    const booking = related.bookings.get(reg.bookingId);
    const customer = related.customers.get(reg.customerId);
    const vehicle = related.vehicles.get(reg.vehicleId);
    const progress = checklistProgress(reg);
    return {
      ...reg,
      stage: registrationStage(reg),
      bookingReference: booking?.reference ?? reg.bookingId,
      bookingStatus: booking?.status ?? 'cancelled',
      customerName: customer?.fullName ?? 'Unknown customer',
      customerPhone: customer?.phone ?? '',
      model: vehicle?.model ?? booking?.model ?? '',
      variant: vehicle?.variant ?? booking?.variant ?? '',
      colour: vehicle?.colour ?? booking?.colour ?? '',
      vin: vehicle?.vin ?? '',
      checklistDone: progress.done,
      checklistTotal: progress.total,
      feeStatus: feeStatus(reg),
      openObjections: openObjections(reg),
      ...(booking?.status === 'cancelled' ? { daysWaiting: 0, stuck: false } : registrationWait(reg, todayInIndia())),
    };
  }

  private checkPolicyDates(from?: string, to?: string): void {
    if (from && to && to < from) throw ValidationException.forField('policyValidTo', 'The policy cannot end before it starts');
  }
}

