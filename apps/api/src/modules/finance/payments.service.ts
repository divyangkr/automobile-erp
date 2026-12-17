import { Injectable, NotFoundException } from '@nestjs/common';
import type { Payment, PaymentView, RecordInvoicePaymentRequest } from '@erp/shared-types';
import { todayInIndia } from '../../common/dates';
import { ValidationException } from '../../common/validation/validation.exception';
import { assertNotAfter, assertNotBefore, byId } from '../crm/crm.rules';
import { CustomersRepository } from '../crm/customers.repository';
import { BookingsRepository } from '../sales/bookings.repository';
import { BookingsService } from '../sales/bookings.service';
import { PaymentsRepository } from '../sales/payments.repository';
import { invoiceReceived } from './finance.calculations';
import type { PaymentQuery } from './finance.schema';
import { InvoicesRepository } from './invoices.repository';

const formatInr = (amount: number) => `₹${new Intl.NumberFormat('en-IN').format(amount)}`;

/**
 * Customer payments as Finance sees them. The records are the Sales payments collection (one source); Finance
 * records new payments against an invoice, within its outstanding balance and the Sales booking rules.
 */
@Injectable()
export class PaymentsService {
  constructor(
    private readonly payments: PaymentsRepository,
    private readonly invoices: InvoicesRepository,
    private readonly bookings: BookingsRepository,
    private readonly customers: CustomersRepository,
    private readonly sales: BookingsService,
  ) {}

  async list(query: PaymentQuery = {}): Promise<PaymentView[]> {
    const [payments, invoices, bookings, customers] = await Promise.all([
      this.payments.findAll(),
      this.invoices.findAll(),
      this.bookings.findAll(),
      this.customers.findAll(),
    ]);
    const invoiceMap = byId(invoices);
    const bookingMap = byId(bookings);
    const customerMap = byId(customers);
    const term = query.search?.toLowerCase();
    return payments
      .filter((p) => !query.mode || p.mode === query.mode)
      .filter((p) => !query.invoiceId || p.invoiceId === query.invoiceId)
      .filter((p) => (!query.from || p.receivedOn >= query.from) && (!query.to || p.receivedOn <= query.to))
      .map((p) => ({
        ...p,
        customerName: customerMap.get(p.customerId)?.fullName ?? p.customerId,
        bookingReference: p.bookingId ? bookingMap.get(p.bookingId)?.reference : undefined,
        invoiceNumber: p.invoiceId ? invoiceMap.get(p.invoiceId)?.invoiceNumber : undefined,
      }))
      .filter(
        (p) =>
          !term ||
          [p.id, p.customerName, p.bookingReference, p.invoiceNumber, p.reference].some((v) => v?.toLowerCase().includes(term)),
      )
      .sort((a, b) => b.receivedOn.localeCompare(a.receivedOn) || b.id.localeCompare(a.id));
  }

  async findOne(id: string): Promise<Payment> {
    const payment = await this.payments.findById(id);
    if (!payment) throw new NotFoundException(`Payment ${id} was not found`);
    return payment;
  }

  /** A payment against an active invoice: no more than its outstanding balance, dated between the booking and today. */
  async record(input: RecordInvoicePaymentRequest): Promise<Payment> {
    const invoice = await this.invoices.findById(input.invoiceId);
    if (!invoice) throw ValidationException.forField('invoiceId', `Invoice ${input.invoiceId} does not exist`);
    if (invoice.status !== 'active') {
      throw ValidationException.forField('invoiceId', `Invoice ${invoice.invoiceNumber} is cancelled and takes no payments`);
    }
    const outstanding = Math.max(invoice.totalAmount - invoiceReceived(invoice, await this.payments.findAll()), 0);
    if (outstanding === 0) throw ValidationException.forField('amount', `Invoice ${invoice.invoiceNumber} is fully paid`);
    if (input.amount > outstanding) {
      throw ValidationException.forField('amount', `The amount is more than the outstanding balance of ${formatInr(outstanding)}`);
    }
    const booking = await this.bookings.findById(invoice.bookingId);
    assertNotAfter(input.receivedOn, todayInIndia(), 'receivedOn', 'The received date cannot be in the future');
    assertNotBefore(input.receivedOn, booking?.bookingDate ?? input.receivedOn, 'receivedOn', 'The received date cannot be before the booking date');
    // The same rules as a payment recorded in Sales (active booking, its customer, within the booking balance).
    await this.sales.assertPaymentAllowed(invoice.bookingId, invoice.customerId, input.amount);

    return this.payments.create({
      customerId: invoice.customerId,
      bookingId: invoice.bookingId,
      invoiceId: invoice.id,
      purpose: 'payment',
      amount: input.amount,
      mode: input.mode,
      receivedOn: input.receivedOn,
      ...(input.reference ? { reference: input.reference } : {}),
    });
  }
}
