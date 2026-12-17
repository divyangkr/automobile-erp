import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  Invoice,
  AdjustmentRequest,
  AuthUser,
  Booking,
  BookingDetail,
  BookingView,
  CompleteDeliveryRequest,
  ConvertQuotationRequest,
  Customer,
  CustomerDocument,
  IsoDate,
  Payment,
  Quotation,
  RecordPaymentRequest,
  UpdateBookingRequest,
  UpdateDeliveryRequest,
  Vehicle,
} from '@erp/shared-types';
import { todayInIndia } from '../../common/dates';
import { FieldConflictException, ValidationException } from '../../common/validation/validation.exception';
import { assertNotAfter, assertNotBefore, assertNotCleared, byId } from '../crm/crm.rules';
import { CustomersRepository } from '../crm/customers.repository';
import { TestDrivesRepository } from '../crm/test-drives.repository';
import { EmployeesRepository } from '../employees/employees.repository';
import { assertActiveEmployee } from '../employees/employees.rules';
import { VehiclesRepository } from '../inventory/vehicles.repository';
import { InvoicesRepository } from '../finance/invoices.repository';
import { CUSTOMER_DOCUMENTS, isOpenForChanges, withVehicle } from '../registrations/registrations.calculations';
import { RegistrationsRepository } from '../registrations/registrations.repository';
import { NotificationsService } from '../notifications/notifications.service';
import { BookingsRepository } from './bookings.repository';
import { PaymentsRepository } from './payments.repository';
import { QuotationsRepository } from './quotations.repository';
import {
  bookingAccount,
  bookingJourney,
  deliveryReadiness,
  isActiveBooking,
  isAllocatable,
  missingChecks,
  nextBookingReference,
  PRICE_FIELDS,
} from './sales.calculations';
import type { BookingQuery } from './sales.schema';

const formatInr = (amount: number) => `₹${new Intl.NumberFormat('en-IN').format(amount)}`;

/**
 * Bookings, payments against them, vehicle allocation and delivery. Rules:
 * - bookings are created only from accepted quotations (QuotationsService.convert);
 * - only active bookings (confirmed, allocated) take payments, vehicles and delivery steps;
 * - a vehicle is reserved for one active booking at a time and must match model, variant and colour;
 * - payments may not exceed the amount payable; an Administrator can adjust the payable amount;
 * - a booking is completed only by recording the delivery, once every readiness check passes.
 */
@Injectable()
export class BookingsService {
  constructor(
    private readonly bookings: BookingsRepository,
    private readonly payments: PaymentsRepository,
    private readonly quotations: QuotationsRepository,
    private readonly customers: CustomersRepository,
    private readonly vehicles: VehiclesRepository,
    private readonly employees: EmployeesRepository,
    private readonly invoices: InvoicesRepository,
    private readonly testDrives: TestDrivesRepository,
    private readonly notifications: NotificationsService,
    private readonly registrations: RegistrationsRepository,
  ) {}

  // ---------------------------------------------------------------- reading

  async list(query: BookingQuery = {}): Promise<BookingView[]> {
    const [bookings, payments, customers, vehicles, invoices] = await Promise.all([
      this.bookings.findAll(),
      this.payments.findAll(),
      this.customers.findAll(),
      this.vehicles.findAll(),
      this.invoices.findAll(),
    ]);
    const invoiceDates = new Map(invoices.filter((i) => i.status === 'active').map((i) => [i.bookingId, i.invoiceDate]));
    const customerMap = byId(customers);
    const vehicleMap = byId(vehicles);
    const term = query.search?.toLowerCase();
    const digits = term?.replace(/\D/g, '') ?? '';

    return bookings
      .filter((b) => !query.status || b.status === query.status)
      .filter((b) => !query.customerId || b.customerId === query.customerId)
      .map((b) => this.view(b, payments, customerMap.get(b.customerId), b.vehicleId ? vehicleMap.get(b.vehicleId) : undefined, invoiceDates.get(b.id)))
      .filter((b) => !query.handoverStatus || b.handoverStatus === query.handoverStatus)
      .filter(
        (b) =>
          !term ||
          [b.id, b.reference, b.customerName, `${b.model} ${b.variant}`, b.colour, b.vehicleLabel].some((v) =>
            v?.toLowerCase().includes(term),
          ) ||
          (digits.length >= 3 && Boolean(b.customerPhone?.includes(digits))),
      )
      .sort((a, b) => b.bookingDate.localeCompare(a.bookingDate) || b.id.localeCompare(a.id));
  }

  async detail(id: string): Promise<BookingDetail> {
    const booking = await this.getRecord(id);
    const [payments, customer, vehicle, invoice] = await Promise.all([
      this.payments.findAll(),
      this.customers.findById(booking.customerId),
      booking.vehicleId ? this.vehicles.findById(booking.vehicleId) : Promise.resolve(undefined),
      this.activeInvoice(id),
    ]);
    const view = this.view(booking, payments, customer, vehicle, invoice?.invoiceDate);
    return {
      ...view,
      invoice: invoice && { id: invoice.id, invoiceNumber: invoice.invoiceNumber },
      payments: payments
        .filter((p) => p.bookingId === id)
        .sort((a, b) => a.receivedOn.localeCompare(b.receivedOn) || a.id.localeCompare(b.id)),
      vehicle,
      readiness: deliveryReadiness(booking, vehicle, view),
    };
  }

  // ---------------------------------------------------------------- creating (from a quotation)

  /** Called by QuotationsService.convert once the quotation and request have been checked. */
  async createFromQuotation(
    quotation: Quotation & { customerId: string },
    input: ConvertQuotationRequest & { bookingDate: IsoDate; colour: string },
  ): Promise<Booking> {
    const existing = await this.bookings.findAll();
    const price = Object.fromEntries(PRICE_FIELDS.map((field) => [field, quotation[field]])) as Record<(typeof PRICE_FIELDS)[number], number>;
    const booking = await this.bookings.create({
      reference: nextBookingReference(input.bookingDate, existing.map((b) => b.reference)),
      quotationId: quotation.id,
      customerId: quotation.customerId,
      salesExecutiveId: input.salesExecutiveId ?? quotation.salesExecutiveId,
      model: quotation.model,
      variant: quotation.variant,
      colour: input.colour,
      fuelType: quotation.fuelType,
      ...price,
      totalAmount: quotation.totalAmount,
      bookingDate: input.bookingDate,
      bookingAmount: input.bookingAmount,
      expectedDeliveryDate: input.expectedDeliveryDate,
      status: 'confirmed',
    });
    // The booking amount is its own payment record, separate from later payments.
    await this.payments.create({
      customerId: booking.customerId,
      bookingId: booking.id,
      purpose: 'booking_amount',
      amount: input.bookingAmount,
      mode: input.paymentMode,
      receivedOn: input.bookingDate,
      ...(input.paymentReference ? { reference: input.paymentReference } : {}),
    });
    // Inventory hears that the booking needs a car; the sales executive that it waits for one, then that it has one.
    const customer = await this.customers.findById(booking.customerId);
    const car = `${booking.model} ${booking.variant}, ${booking.colour}`;
    const link = `/sales/bookings/${booking.id}`;
    await this.notifications.notifyPermission('vehicles:write', {
      type: 'allocation_needed',
      title: `Allocate a car · ${booking.reference}`,
      detail: `${car} for ${customer?.fullName ?? booking.customerId}`,
      link,
      bookingId: booking.id,
    });
    await this.notifications.notifyEmployee(booking.salesExecutiveId, {
      type: 'allocation_pending',
      title: `Allocation pending · ${booking.reference}`,
      detail: `${customer?.fullName ?? booking.customerId} · ${car} · waiting for Inventory`,
      link,
      bookingId: booking.id,
    });
    return booking;
  }

  // ---------------------------------------------------------------- changing

  async update(id: string, changes: Partial<UpdateBookingRequest>): Promise<BookingDetail> {
    const booking = await this.getActive(id, 'edited');
    assertNotCleared(changes, ['expectedDeliveryDate']);
    assertNotBefore(changes.expectedDeliveryDate, booking.bookingDate, 'expectedDeliveryDate', 'Expected delivery cannot be before the booking date');
    await assertActiveEmployee(this.employees, changes.salesExecutiveId, 'salesExecutiveId', booking.salesExecutiveId);
    await this.bookings.update(id, changes as Partial<Booking>);
    return this.detail(id);
  }

  async cancel(id: string, reason: string): Promise<BookingDetail> {
    const booking = await this.getActive(id, 'cancelled');
    const invoice = await this.activeInvoice(id);
    if (invoice) {
      throw new ConflictException(`This booking is invoiced (${invoice.invoiceNumber}). Accounts must cancel the invoice first.`);
    }
    if (booking.vehicleId) await this.releaseVehicle(booking.vehicleId);
    await this.bookings.update(id, {
      status: 'cancelled',
      cancelledOn: todayInIndia(),
      cancellationReason: reason,
      vehicleId: undefined,
      allocatedOn: undefined,
    });
    // A registration not yet sent to the RTO goes with the booking; one already sent stays on record.
    const registration = await this.registrationOf(id);
    if (registration?.status === 'preparing') await this.registrations.delete(registration.id);
    await this.notifications.resolve(id, 'allocation_pending', 'allocation_needed');
    return this.detail(id);
  }

  /** Ticks one of the customer's papers on the booking, before its registration starts. */
  async setCustomerDocument(id: string, key: string, done: boolean): Promise<BookingDetail> {
    const booking = await this.getRecord(id);
    if (!CUSTOMER_DOCUMENTS.includes(key as CustomerDocument)) throw new NotFoundException(`No customer document ${key}`);
    if (booking.status === 'cancelled') throw new ConflictException('This booking is cancelled');
    const registration = await this.registrationOf(id);
    if (registration) throw new ConflictException(`The registration has started (${registration.id}); tick its documents there`);
    const others = (booking.customerDocuments ?? []).filter((d) => d.key !== key);
    const current = booking.customerDocuments?.find((d) => d.key === key);
    await this.bookings.update(id, {
      customerDocuments: done ? [...others, current ?? { key: key as CustomerDocument, doneOn: todayInIndia() }] : others,
    });
    return this.detail(id);
  }

  /** Admin only. Removes a cancelled booking that has no payments; its quotation can then be booked again. */
  async remove(id: string): Promise<void> {
    const booking = await this.getRecord(id);
    if (booking.status !== 'cancelled') {
      throw new ConflictException('Only cancelled bookings can be deleted. Cancel the booking first.');
    }
    const payments = (await this.payments.findAll()).filter((p) => p.bookingId === id);
    if (payments.length > 0) {
      throw new ConflictException(`This booking has ${payments.length} payment(s) on record, so it is kept for the accounts.`);
    }
    if (booking.quotationId) await this.quotations.update(booking.quotationId, { bookingId: undefined });
    await this.bookings.delete(id);
  }

  // ---------------------------------------------------------------- vehicle allocation (Inventory)

  /** Vehicles that match the booking (model, variant, colour) and are available: received, inspected, not reserved. */
  async allocationOptions(id: string): Promise<Vehicle[]> {
    const booking = await this.getRecord(id);
    return (await this.vehicles.findAll())
      .filter((v) => v.model === booking.model && v.variant === booking.variant && v.colour === booking.colour && isAllocatable(v))
      .sort((a, b) => (a.receivedOn ?? '').localeCompare(b.receivedOn ?? '') || a.id.localeCompare(b.id));
  }

  async allocate(id: string, vehicleId: string): Promise<BookingDetail> {
    const booking = await this.getActive(id, 'given a vehicle');
    if (booking.vehicleId === vehicleId) return this.detail(id);
    const invoice = await this.activeInvoice(id);
    if (invoice) {
      throw new FieldConflictException('vehicleId', `This booking is invoiced (${invoice.invoiceNumber}) for its vehicle. Accounts must cancel the invoice first.`);
    }

    const vehicle = await this.vehicles.findById(vehicleId);
    if (!vehicle) throw ValidationException.forField('vehicleId', `Vehicle ${vehicleId} does not exist`);
    if (vehicle.model !== booking.model || vehicle.variant !== booking.variant || vehicle.colour !== booking.colour) {
      throw ValidationException.forField(
        'vehicleId',
        `${vehicle.id} is a ${vehicle.model} ${vehicle.variant} in ${vehicle.colour}; this booking is for a ${booking.model} ${booking.variant} in ${booking.colour}`,
      );
    }
    const holder = (await this.bookings.findAll()).find((b) => b.id !== id && b.vehicleId === vehicleId && isActiveBooking(b));
    if (holder) throw new FieldConflictException('vehicleId', `${vehicle.id} is already allocated to booking ${holder.reference}`);
    if (!isAllocatable(vehicle)) {
      const reason: Record<Vehicle['status'], string> = {
        in_transit: 'still in transit. Inventory must receive and inspect it first',
        received: 'not yet through its arrival inspection',
        in_stock: '',
        allotted: 'already reserved',
        sold: 'sold',
      };
      throw new FieldConflictException('vehicleId', `${vehicle.id} is ${reason[vehicle.status]}`);
    }

    const registration = await this.registrationOf(id);
    if (registration && !isOpenForChanges(registration)) {
      throw new FieldConflictException('vehicleId', `The current car's registration (${registration.id}) is already with the RTO, so the car cannot change`);
    }

    if (booking.vehicleId) await this.releaseVehicle(booking.vehicleId);
    if (registration) await this.registrations.update(registration.id, withVehicle(registration, vehicleId));
    await this.vehicles.update(vehicleId, { status: 'allotted' });
    await this.bookings.update(id, { vehicleId, allocatedOn: todayInIndia(), status: 'allocated' });
    await this.notifications.resolve(id, 'allocation_pending', 'allocation_needed');
    const customer = await this.customers.findById(booking.customerId);
    await this.notifications.notifyEmployee(booking.salesExecutiveId, {
      type: 'vehicle_allocated',
      title: `${booking.vehicleId ? 'Car changed' : 'Car allocated'} · ${booking.reference}`,
      detail: `${customer?.fullName ?? booking.customerId} · ${vehicle.model} ${vehicle.variant}, ${vehicle.colour} · ${vehicle.id}`,
      link: `/sales/bookings/${id}`,
      bookingId: id,
    });
    return this.detail(id);
  }

  /** An allotted vehicle goes back to available stock (only inspected vehicles in the yard are ever allotted). */
  private async releaseVehicle(vehicleId: string): Promise<void> {
    const vehicle = await this.vehicles.findById(vehicleId);
    if (vehicle && vehicle.status === 'allotted') {
      await this.vehicles.update(vehicleId, { status: 'in_stock' });
    }
  }

  // ---------------------------------------------------------------- payments

  async recordPayment(id: string, input: RecordPaymentRequest): Promise<BookingDetail> {
    const booking = await this.getActive(id, 'paid against');
    await this.assertWithinBalance(booking, input.amount);
    const today = todayInIndia();
    assertNotAfter(input.receivedOn, today, 'receivedOn', 'The received date cannot be in the future');
    assertNotBefore(input.receivedOn, booking.bookingDate, 'receivedOn', 'The received date cannot be before the booking date');
    // Once the booking is invoiced, its payments belong to the invoice too.
    const invoice = await this.activeInvoice(id);
    await this.payments.create({
      customerId: booking.customerId,
      bookingId: id,
      ...(invoice ? { invoiceId: invoice.id } : {}),
      purpose: 'payment',
      amount: input.amount,
      mode: input.mode,
      receivedOn: input.receivedOn,
      ...(input.reference ? { reference: input.reference } : {}),
    });
    return this.detail(id);
  }

  /**
   * Used by Finance when a payment is recorded against a booking through /api/finance/payments,
   * so the same rules apply there.
   */
  async assertPaymentAllowed(bookingId: string, customerId: string, amount: number): Promise<void> {
    const booking = await this.bookings.findById(bookingId);
    if (!booking) throw ValidationException.forField('bookingId', `Booking ${bookingId} does not exist`);
    if (booking.customerId !== customerId) {
      throw ValidationException.forField('customerId', `Booking ${booking.reference} belongs to another customer`);
    }
    if (!isActiveBooking(booking)) {
      throw ValidationException.forField('bookingId', `Booking ${booking.reference} is ${booking.status} and takes no more payments`);
    }
    await this.assertWithinBalance(booking, amount);
  }

  private async assertWithinBalance(booking: Booking, amount: number): Promise<void> {
    const { outstanding } = bookingAccount(booking, await this.payments.findAll());
    if (amount > outstanding) {
      throw ValidationException.forField(
        'amount',
        outstanding === 0
          ? 'This booking is fully paid. An administrator must record an adjustment before more can be received.'
          : `The amount is more than the outstanding balance of ${formatInr(outstanding)}. An administrator must record an adjustment first.`,
      );
    }
  }

  /** Authorised adjustment of the amount payable (Administrator). */
  async addAdjustment(id: string, input: AdjustmentRequest, user: AuthUser): Promise<BookingDetail> {
    const booking = await this.getActive(id, 'adjusted');
    if (input.amount === 0) throw ValidationException.forField('amount', 'The adjustment cannot be zero');
    const invoice = await this.activeInvoice(id);
    if (invoice) {
      throw new ConflictException(
        `The invoice ${invoice.invoiceNumber} fixes the amount payable. Accounts must cancel it before an adjustment, then invoice again.`,
      );
    }
    const account = bookingAccount(booking, await this.payments.findAll());
    if (account.payable + input.amount < account.received) {
      throw ValidationException.forField(
        'amount',
        `The payable amount cannot go below the ${formatInr(account.received)} already received`,
      );
    }
    await this.bookings.update(id, {
      adjustments: [
        ...(booking.adjustments ?? []),
        { amount: input.amount, reason: input.reason, recordedOn: todayInIndia(), recordedBy: user.name },
      ],
    });
    return this.detail(id);
  }

  // ---------------------------------------------------------------- delivery

  async updateDelivery(id: string, changes: Partial<UpdateDeliveryRequest>): Promise<BookingDetail> {
    const booking = await this.getActive(id, 'prepared for delivery');
    if (!booking.vehicleId) throw ValidationException.forField('delivery', 'Allocate a vehicle before preparing the delivery');
    assertNotBefore(changes.scheduledOn ?? undefined, todayInIndia(), 'scheduledOn', 'The delivery date cannot be in the past');
    const current = booking.delivery ?? { pdiDone: false, documentsReady: false, accessoriesFitted: false };
    await this.bookings.update(id, { delivery: { ...current, ...(changes as Partial<Booking['delivery']>) } as Booking['delivery'] });
    return this.detail(id);
  }

  /** Hands over the vehicle: the booking is completed and the vehicle sold. */
  async deliver(id: string, input: CompleteDeliveryRequest): Promise<BookingDetail> {
    const booking = await this.getActive(id, 'delivered');
    const detail = await this.detail(id);
    if (!detail.readiness.ready) {
      throw ValidationException.forField('delivery', `Not ready for delivery: ${missingChecks(detail.readiness).join('; ')}`);
    }
    assertNotAfter(input.deliveredOn, todayInIndia(), 'deliveredOn', 'The delivery date cannot be in the future');
    assertNotBefore(input.deliveredOn, booking.allocatedOn ?? booking.bookingDate, 'deliveredOn', 'The delivery date cannot be before the vehicle was allocated');
    await assertActiveEmployee(this.employees, input.handedOverById, 'handedOverById');
    // CRM: a vehicle that leaves the dealership cannot keep a test drive booked on it.
    const testDrive = (await this.testDrives.findAll()).find((t) => t.vehicleId === booking.vehicleId && t.status === 'scheduled');
    if (testDrive) {
      throw new ConflictException(
        `This vehicle has a test drive scheduled on ${testDrive.scheduledOn} (${testDrive.id}). Move it to another vehicle or cancel it in CRM first.`,
      );
    }

    await this.vehicles.update(booking.vehicleId!, { status: 'sold' });
    await this.bookings.update(id, {
      status: 'completed',
      completedOn: input.deliveredOn,
      delivery: {
        ...booking.delivery!,
        deliveredOn: input.deliveredOn,
        ...(input.handedOverById ? { handedOverById: input.handedOverById } : {}),
        ...(input.notes ? { notes: input.notes } : {}),
      },
    });
    return this.detail(id);
  }

  // ---------------------------------------------------------------- helpers

  async getRecord(id: string): Promise<Booking> {
    const booking = await this.bookings.findById(id);
    if (!booking) throw new NotFoundException(`Booking ${id} was not found`);
    return booking;
  }

  /** The booking's invoice, unless cancelled (Finance). */
  async activeInvoice(bookingId: string): Promise<Invoice | undefined> {
    return (await this.invoices.findAll()).find((i) => i.bookingId === bookingId && i.status === 'active');
  }

  private async registrationOf(bookingId: string) {
    return (await this.registrations.findAll()).find((r) => r.bookingId === bookingId);
  }

  private async getActive(id: string, action: string): Promise<Booking> {
    const booking = await this.getRecord(id);
    if (!isActiveBooking(booking)) {
      throw ValidationException.forField('status', `A ${booking.status} booking cannot be ${action}`);
    }
    return booking;
  }

  private view(booking: Booking, payments: Payment[], customer: Customer | undefined, vehicle: Vehicle | undefined, invoicedOn: string | undefined): BookingView {
    const account = bookingAccount(booking, payments);
    return {
      ...booking,
      ...account,
      customerName: customer?.fullName ?? booking.customerId,
      customerPhone: customer?.phone,
      vehicleLabel: vehicle ? `${vehicle.model} ${vehicle.variant} · ${vehicle.colour} · ${vehicle.vin}` : undefined,
      handoverStatus: deliveryReadiness(booking, vehicle, account).handoverStatus,
      invoicedOn,
      journey: bookingJourney(booking, invoicedOn, todayInIndia()),
    };
  }
}
