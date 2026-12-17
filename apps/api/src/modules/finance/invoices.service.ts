import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  AuthUser,
  Booking,
  CreateInvoiceRequest,
  Customer,
  Invoice,
  InvoiceableBooking,
  InvoiceDetail,
  InvoiceView,
  Payment,
  Vehicle,
} from '@erp/shared-types';
import { todayInIndia } from '../../common/dates';
import { FieldConflictException, ValidationException } from '../../common/validation/validation.exception';
import { assertNotAfter, assertNotBefore, byId } from '../crm/crm.rules';
import { CustomersRepository } from '../crm/customers.repository';
import { VehiclesRepository } from '../inventory/vehicles.repository';
import { newRegistration } from '../registrations/registrations.calculations';
import { RegistrationsRepository } from '../registrations/registrations.repository';
import { BookingsRepository } from '../sales/bookings.repository';
import { PaymentsRepository } from '../sales/payments.repository';
import { bookingRate } from '../sales/sales.calculations';
import {
  invoiceAmounts,
  invoiceLines,
  invoiceReceived,
  isInvoiceable,
  nextInvoiceNumber,
  paymentStatusOf,
} from './finance.calculations';
import type { InvoiceQuery } from './finance.schema';
import { GstRatesRepository } from './gst-rates.repository';
import { InvoicesRepository } from './invoices.repository';

/**
 * Customer invoices, one active invoice per booking. Amounts come from the booking's agreed price and the GST rate
 * table on the invoice date, and are then fixed. Payment status is worked out from the booking's payments.
 */
@Injectable()
export class InvoicesService {
  constructor(
    private readonly invoices: InvoicesRepository,
    private readonly bookings: BookingsRepository,
    private readonly payments: PaymentsRepository,
    private readonly customers: CustomersRepository,
    private readonly vehicles: VehiclesRepository,
    private readonly gstRates: GstRatesRepository,
    private readonly registrations: RegistrationsRepository,
  ) {}

  async list(query: InvoiceQuery = {}): Promise<InvoiceView[]> {
    const context = await this.context();
    const term = query.search?.toLowerCase();
    return context.invoices
      .filter((i) => !query.status || i.status === query.status)
      .filter((i) => (!query.from || i.invoiceDate >= query.from) && (!query.to || i.invoiceDate <= query.to))
      .map((i) => this.view(i, context))
      .filter((i) => !query.paymentStatus || (i.status === 'active' && i.paymentStatus === query.paymentStatus))
      .filter(
        (i) =>
          !term ||
          [i.invoiceNumber, i.id, i.customerName, i.bookingReference, i.vehicleLabel, i.vin, i.customerPhone].some((v) =>
            v?.toLowerCase().includes(term),
          ),
      )
      .sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate) || b.invoiceNumber.localeCompare(a.invoiceNumber));
  }

  async detail(id: string): Promise<InvoiceDetail> {
    const invoice = await this.getRecord(id);
    const context = await this.context();
    const booking = context.bookings.get(invoice.bookingId);
    return {
      ...this.view(invoice, context),
      payments: context.payments
        .filter((p) => p.bookingId === invoice.bookingId)
        .sort((a, b) => a.receivedOn.localeCompare(b.receivedOn) || a.id.localeCompare(b.id)),
      lines: booking ? invoiceLines(booking) : [],
    };
  }

  /** Bookings ready for an invoice: allocated or completed, with no active invoice. */
  async invoiceable(): Promise<InvoiceableBooking[]> {
    const [bookings, invoices, payments, customers, vehicles, rates] = await Promise.all([
      this.bookings.findAll(),
      this.invoices.findAll(),
      this.payments.findAll(),
      this.customers.findAll(),
      this.vehicles.findAll(),
      this.gstRates.findAll(),
    ]);
    const invoiced = new Set(invoices.filter((i) => i.status === 'active').map((i) => i.bookingId));
    const customerMap = byId(customers);
    const vehicleMap = byId(vehicles);
    return bookings
      .filter((b) => isInvoiceable(b) && !invoiced.has(b.id))
      .map((b) => ({
        bookingId: b.id,
        reference: b.reference,
        customerName: customerMap.get(b.customerId)?.fullName ?? b.customerId,
        vehicleLabel: vehicleLabel(b, b.vehicleId ? vehicleMap.get(b.vehicleId) : undefined),
        status: b.status,
        totalAmount: invoiceAmounts(b, bookingRate(b, rates)).totalAmount,
        received: payments.filter((p) => p.bookingId === b.id).reduce((sum, p) => sum + p.amount, 0),
        rate: bookingRate(b, rates),
      }))
      .sort((a, b) => a.reference.localeCompare(b.reference));
  }

  async create(input: CreateInvoiceRequest, user: AuthUser): Promise<InvoiceDetail> {
    const booking = await this.bookings.findById(input.bookingId);
    if (!booking) throw ValidationException.forField('bookingId', `Booking ${input.bookingId} does not exist`);
    if (booking.status === 'cancelled') {
      throw ValidationException.forField('bookingId', `Booking ${booking.reference} is cancelled and cannot be invoiced`);
    }
    if (!isInvoiceable(booking)) {
      throw ValidationException.forField(
        'bookingId',
        `Booking ${booking.reference} has no vehicle allocated yet. Only allocated or delivered bookings can be invoiced`,
      );
    }
    const all = await this.invoices.findAll();
    const existing = all.find((i) => i.bookingId === booking.id && i.status === 'active');
    if (existing) {
      throw new FieldConflictException('bookingId', `Booking ${booking.reference} is already invoiced as ${existing.invoiceNumber}`);
    }

    const today = todayInIndia();
    const invoiceDate = input.invoiceDate ?? today;
    assertNotAfter(invoiceDate, today, 'invoiceDate', 'The invoice date cannot be in the future');
    assertNotBefore(invoiceDate, booking.bookingDate, 'invoiceDate', 'The invoice date cannot be before the booking date');

    const rates = await this.gstRates.findAll();
    const created = await this.invoices.create({
      invoiceNumber: nextInvoiceNumber(invoiceDate, all.map((i) => i.invoiceNumber)),
      bookingId: booking.id,
      customerId: booking.customerId,
      vehicleId: booking.vehicleId!,
      invoiceDate,
      ...invoiceAmounts(booking, bookingRate(booking, rates)),
      status: 'active',
      ...(input.notes ? { notes: input.notes } : {}),
    });
    // Payments already made against the booking (the booking amount and later ones) count towards the invoice.
    await this.linkPayments(booking.id, created.id);
    // The car is sold on paper, so its registration can start (unless Sales already started it).
    if (!(await this.registrations.findAll()).some((r) => r.bookingId === booking.id)) {
      await this.registrations.create(newRegistration(booking, {}, user, today, `Started when invoiced (${created.invoiceNumber})`));
    }
    return this.detail(created.id);
  }

  /**
   * Cancelling keeps the record (and its number) and unlinks the payments, which stay with the booking.
   * The booking can then be invoiced again, e.g. after an adjustment.
   */
  async cancel(id: string, reason: string): Promise<InvoiceDetail> {
    const invoice = await this.getRecord(id);
    if (invoice.status === 'cancelled') throw new ConflictException(`Invoice ${invoice.invoiceNumber} is already cancelled`);
    const booking = await this.bookings.findById(invoice.bookingId);
    if (booking?.status === 'completed') {
      throw new ConflictException('The vehicle has been delivered, so the invoice for this sale is kept');
    }
    await this.invoices.update(id, { status: 'cancelled', cancelledOn: todayInIndia(), cancellationReason: reason });
    await this.linkPayments(invoice.bookingId, undefined);
    return this.detail(id);
  }

  async getRecord(id: string): Promise<Invoice> {
    const invoice = await this.invoices.findById(id);
    if (!invoice) throw new NotFoundException(`Invoice ${id} was not found`);
    return invoice;
  }

  // ---------------------------------------------------------------- helpers

  private async linkPayments(bookingId: string, invoiceId: string | undefined): Promise<void> {
    const payments = (await this.payments.findAll()).filter((p) => p.bookingId === bookingId && p.invoiceId !== invoiceId);
    for (const payment of payments) await this.payments.update(payment.id, { invoiceId });
  }

  private async context() {
    const [invoices, bookings, payments, customers, vehicles] = await Promise.all([
      this.invoices.findAll(),
      this.bookings.findAll(),
      this.payments.findAll(),
      this.customers.findAll(),
      this.vehicles.findAll(),
    ]);
    return { invoices, bookings: byId(bookings), payments, customers: byId(customers), vehicles: byId(vehicles) };
  }

  private view(
    invoice: Invoice,
    context: { bookings: Map<string, Booking>; payments: Payment[]; customers: Map<string, Customer>; vehicles: Map<string, Vehicle> },
  ): InvoiceView {
    const booking = context.bookings.get(invoice.bookingId);
    const customer = context.customers.get(invoice.customerId);
    const vehicle = context.vehicles.get(invoice.vehicleId);
    const received = invoice.status === 'active' ? invoiceReceived(invoice, context.payments) : 0;
    return {
      ...invoice,
      customerName: customer?.fullName ?? invoice.customerId,
      customerPhone: customer?.phone,
      bookingReference: booking?.reference ?? invoice.bookingId,
      vehicleLabel: booking ? vehicleLabel(booking, vehicle) : (vehicle ? `${vehicle.model} ${vehicle.variant}` : invoice.vehicleId),
      vin: vehicle?.vin,
      received,
      outstanding: invoice.status === 'active' ? Math.max(invoice.totalAmount - received, 0) : 0,
      paymentStatus: paymentStatusOf(invoice.totalAmount, received),
    };
  }
}

function vehicleLabel(booking: Pick<Booking, 'model' | 'variant' | 'colour'>, vehicle?: Vehicle): string {
  return `${vehicle?.model ?? booking.model} ${vehicle?.variant ?? booking.variant} · ${vehicle?.colour ?? booking.colour}`;
}
