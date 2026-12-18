import { HttpException, Injectable } from '@nestjs/common';
import { ConflictException } from '@nestjs/common';
import type {
  AiAllocationRequest,
  AiBookingRequest,
  AiDeliveryRequest,
  AiWhatsAppRequest,
  BookingView,
  CreateFollowUpRequest,
  CreateInvoiceRequest,
  FollowUpChannel,
  PaymentMode,
  UpdateDeliveryRequest,
} from '@erp/shared-types';
import { addDays, todayInIndia } from '../../../common/dates';
import { validate } from '../../../common/validation/schema';
import { ValidationException } from '../../../common/validation/validation.exception';
import { ACTIVE_LEAD_STATUSES } from '../../crm/crm.rules';
import { CustomersService } from '../../crm/customers.service';
import { createFollowUpSchema } from '../../crm/follow-ups.schema';
import { FollowUpsService } from '../../crm/follow-ups.service';
import { LeadsService } from '../../crm/leads.service';
import { createInvoiceSchema } from '../../finance/finance.schema';
import { InvoicesService } from '../../finance/invoices.service';
import { BookingsService } from '../../sales/bookings.service';
import { QuotationsService } from '../../sales/quotations.service';
import { effectiveQuotationStatus, isActiveBooking } from '../../sales/sales.calculations';
import { completeDeliverySchema, convertQuotationSchema, PAYMENT_MODES, updateDeliverySchema } from '../../sales/sales.schema';
import { SalesOverviewService } from '../../sales/sales-overview.service';
import type { ErpAction, PreparedAction } from './action-runner';
import { CustomerMessenger } from './customer-messenger';
import { schemaOf } from './tool-fields';

const CHANNELS: readonly FollowUpChannel[] = ['call', 'whatsapp', 'email', 'visit'];
const CHANNEL_LABEL: Record<FollowUpChannel, string> = { call: 'Call', whatsapp: 'WhatsApp', email: 'Email', visit: 'Visit' };
const MODE_LABEL: Record<PaymentMode, string> = { cash: 'Cash', upi: 'UPI', cheque: 'Cheque', bank_transfer: 'Bank transfer', card: 'Card', loan: 'Loan disbursement' };
/** As the booking box on a quotation (QuotationDetail) suggests. */
const DELIVERY_DAYS = 30;

const rupees = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;
const day = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const fail = (field: string, message: string): never => {
  throw ValidationException.forField(field, message);
};
const lines = (rows: [string, string | undefined][]): PreparedAction['fields'] => rows.flatMap(([label, value]) => (value ? [{ label, value }] : []));

interface FollowUpDraft {
  who: string;
  dueOn?: string;
  channel?: FollowUpChannel;
  purpose?: string;
}

interface WhatsAppDraft {
  who: string;
  message: string;
}

interface BookingDraft {
  quotation: string;
  bookingAmount: number;
  paymentMode: PaymentMode;
  paymentReference?: string;
  colour?: string;
  expectedDeliveryDate?: string;
}

interface BookingRef {
  booking: string;
  vehicle?: string;
  invoiceDate?: string;
  deliveredOn?: string;
  notes?: string;
}

/**
 * The steps of a sale after the quotation, for the assistant: a follow-up, booking an accepted quotation, allocating a
 * car, invoicing and the handover. Each goes through the module's own service, so the screens' rules apply when the
 * user confirms; the same rules are checked first so the card only shows what can be saved.
 */
@Injectable()
export class DealActions {
  constructor(
    private readonly leads: LeadsService,
    private readonly customers: CustomersService,
    private readonly followUps: FollowUpsService,
    private readonly quotations: QuotationsService,
    private readonly sales: SalesOverviewService,
    private readonly bookings: BookingsService,
    private readonly invoices: InvoicesService,
    private readonly messenger: CustomerMessenger,
  ) {}

  actions(): Record<string, ErpAction> {
    return {
      schedule_follow_up: {
        guidance: 'For an open lead or a customer. Ask what it is for if not said.',
        fields: {
          who: { description: 'LEAD-… or CUS-… ID, or the lead\'s or customer\'s name', required: true },
          dueOn: { description: 'Due date, YYYY-MM-DD; null for tomorrow' },
          channel: { description: 'How to reach them; null for a call', values: CHANNELS },
          purpose: { description: 'What it is for, e.g. "Share the on-road price"; null if not said', maxLength: 300 },
        },
        prepare: (input) => this.prepareFollowUp(input),
        apply: async (request) => {
          const followUp = await this.followUps.create(validate(createFollowUpSchema, request, 'create'));
          return followUp.leadId ?? followUp.customerId!;
        },
      },
      send_whatsapp: {
        guidance:
          'Sends your message to a lead or customer on WhatsApp, e.g. "follow up with Asha on WhatsApp". Write it yourself from what the user asked and the records you looked up: friendly, short, to the customer, from Demo Motors. No internal notes, and no price, discount or promise the records or the user did not give. WhatsApp only allows it within 24 hours of the customer\'s last message: if refused, offer to schedule a call instead.',
        fields: {
          who: { description: 'LEAD-… or CUS-… ID, or the lead\'s or customer\'s name', required: true },
          message: { description: 'The message, ready to send. *bold* with single asterisks only', required: true, maxLength: 1000 },
        },
        prepare: (input) => this.prepareWhatsApp(input),
        apply: async (request, user) => {
          const { leadId, customerId, text } = request as AiWhatsAppRequest;
          const person = leadId ? await this.leads.get(leadId) : await this.customers.findOne(customerId!);
          return this.messenger.send(person.phone ?? fail('who', `${person.fullName} has no mobile number`), text, user);
        },
      },
      create_booking: {
        guidance:
          'Books a quotation the customer accepted (a draft or sent one is marked accepted on the same card). Needs the booking advance and how it was paid: ask when missing. The car must be free to book.',
        fields: {
          quotation: { description: 'QTN-… ID, or the customer\'s name', required: true },
          bookingAmount: { description: 'Booking advance received, whole rupees', required: true, amount: true },
          paymentMode: { description: 'How the advance was paid', required: true, values: PAYMENT_MODES },
          paymentReference: { description: 'UTR, cheque or receipt number; null if not given' },
          colour: { description: 'Colour, when the quotation has none; null otherwise' },
          expectedDeliveryDate: { description: `Expected delivery, YYYY-MM-DD; null for ${DELIVERY_DAYS} days from today` },
        },
        prepare: (input) => this.prepareBooking(input),
        apply: (request) => this.book(request as AiBookingRequest),
      },
      allocate_vehicle: {
        guidance: 'Gives a booking a matching car from the yard: the oldest one unless the user named a VEH- ID.',
        fields: {
          booking: { description: 'Booking reference (BK/…), BKG- ID, or the customer\'s name', required: true },
          vehicle: { description: 'VEH-… ID if the user chose one; null for the oldest matching car' },
        },
        prepare: (input) => this.prepareAllocation(input),
        apply: async (request) => {
          const { bookingId, vehicleId } = request as AiAllocationRequest;
          await this.bookings.allocate(bookingId, vehicleId);
          return bookingId;
        },
      },
      issue_invoice: {
        guidance: 'Invoices an allocated or delivered booking for its agreed price; one invoice per booking.',
        fields: {
          booking: { description: 'Booking reference (BK/…), BKG- ID, or the customer\'s name', required: true },
          invoiceDate: { description: 'Invoice date, YYYY-MM-DD; null for today' },
          notes: { description: 'Notes; null if none', maxLength: 500 },
        },
        prepare: (input) => this.prepareInvoice(input),
        apply: async (request, user) => (await this.invoices.create(validate(createInvoiceSchema, request, 'create'), user)).id,
      },
      mark_delivered: {
        guidance:
          'Hands the car over and completes the sale. The car must be allocated, in the yard and paid for in full; the pre-delivery inspection, documents and accessories are ticked on the same card when the user says they are done.',
        fields: {
          booking: { description: 'Booking reference (BK/…), BKG- ID, or the customer\'s name', required: true },
          deliveredOn: { description: 'Handover date, YYYY-MM-DD; null for today' },
          notes: { description: 'Handover notes; null if none', maxLength: 500 },
        },
        prepare: (input) => this.prepareDelivery(input),
        apply: (request) => this.deliver(request as AiDeliveryRequest),
      },
    };
  }

  // ---------------------------------------------------------------- follow-up

  private async prepareFollowUp(input: unknown): Promise<PreparedAction> {
    const fields = this.actions().schedule_follow_up.fields;
    const draft = validate(schemaOf<FollowUpDraft>(fields), input, 'create');
    const today = todayInIndia();
    const dueOn = draft.dueOn ?? addDays(today, 1);
    if (dueOn < today) fail('dueOn', 'A follow-up cannot be due in the past');
    const { leadId, customerId, name } = await this.findPerson(draft.who);
    const request: CreateFollowUpRequest = validate(createFollowUpSchema, strip({ kind: 'follow_up', leadId, customerId, dueOn, channel: draft.channel ?? 'call', purpose: draft.purpose }), 'create');
    return {
      action: 'schedule_follow_up',
      title: 'Schedule a follow-up',
      request,
      fields: lines([
        ['With', `${name} · ${leadId ?? customerId}`],
        ['Due', day(dueOn)],
        ['How', CHANNEL_LABEL[request.channel]],
        ['For', request.purpose],
      ]),
      warnings: [],
    };
  }

  /** The open lead or customer meant: by ID, else by name, open leads first. */
  private async findPerson(who: string): Promise<{ leadId?: string; customerId?: string; name: string; phone?: string }> {
    const wanted = who.trim().toLowerCase();
    if (/^lead-\d+$/.test(wanted)) {
      const lead = await this.leads.get(wanted.toUpperCase());
      if (!ACTIVE_LEAD_STATUSES.includes(lead.status)) fail('who', `${lead.id} is ${lead.status}; use the customer instead`);
      return { leadId: lead.id, name: lead.fullName, phone: lead.phone };
    }
    if (/^cus-\d+$/.test(wanted)) {
      const customer = await this.customers.findOne(wanted.toUpperCase());
      return { customerId: customer.id, name: customer.fullName, phone: customer.phone };
    }
    const leads = (await this.leads.list()).filter((l) => ACTIVE_LEAD_STATUSES.includes(l.status) && l.fullName.toLowerCase().includes(wanted));
    const customers = leads.length ? [] : (await this.customers.search()).filter((c) => c.fullName.toLowerCase().includes(wanted));
    const found = [
      ...leads.map((l) => ({ leadId: l.id, customerId: undefined, name: l.fullName, phone: l.phone })),
      ...customers.map((c) => ({ leadId: undefined, customerId: c.id, name: c.fullName, phone: c.phone })),
    ];
    if (found.length !== 1) {
      fail('who', found.length ? `Several match "${who}": ${found.map((f) => `${f.name} (${f.leadId ?? f.customerId})`).join('; ')}. Ask which one.` : `No open lead or customer is called "${who}". Ask for the full name or ID.`);
    }
    return found[0];
  }

  private async prepareWhatsApp(input: unknown): Promise<PreparedAction> {
    const draft = validate(schemaOf<WhatsAppDraft>(this.actions().send_whatsapp.fields), input, 'create');
    const { leadId, customerId, name, phone } = await this.findPerson(draft.who);
    if (!phone) return fail('who', `${name} has no mobile number`);
    await this.messenger.check(phone);
    const request = strip({ leadId, customerId, text: draft.message.trim() }) as AiWhatsAppRequest;
    return {
      action: 'send_whatsapp',
      title: 'Send on WhatsApp',
      request,
      fields: lines([
        ['To', `${name} · ${phone}`],
        ['Message', request.text],
      ]),
      warnings: [],
    };
  }

  // ---------------------------------------------------------------- booking

  private async prepareBooking(input: unknown): Promise<PreparedAction> {
    const draft = validate(schemaOf<BookingDraft>(this.actions().create_booking.fields), input, 'create');
    const today = todayInIndia();
    const wanted = draft.quotation.trim().toLowerCase();
    const open = (await this.quotations.list()).filter((q) => !q.bookingId && ['draft', 'sent', 'accepted'].includes(effectiveQuotationStatus(q, today)));
    let found = open.filter((q) => q.id.toLowerCase() === wanted);
    if (found.length === 0) found = open.filter((q) => q.customerName.toLowerCase().includes(wanted));
    if (found.length !== 1) {
      fail('quotation', found.length ? `Several open quotations match "${draft.quotation}": ${found.map((q) => `${q.id} (${q.customerName}, ${q.model} ${q.variant}, ${rupees(q.totalAmount)})`).join('; ')}. Ask which one.` : `No open quotation matches "${draft.quotation}". It may be booked, rejected or expired; ask for the QTN- ID.`);
    }
    const [q] = found;
    const status = effectiveQuotationStatus(q, today);
    const colour = q.colour ?? draft.colour ?? fail('colour', `Ask which colour (${q.model} ${q.variant})`);
    const item = (await this.sales.catalogue()).find((c) => c.model === q.model && c.variant === q.variant);
    if (draft.colour && !q.colour && item && !item.colours.some((c) => c.toLowerCase() === draft.colour!.toLowerCase())) fail('colour', `${q.model} ${q.variant} comes in ${item.colours.join(', ')}`);
    if (!item || item.available < 1) fail('quotation', `No ${q.model} ${q.variant} is free to book (in stock or on its way and not promised to another booking)`);
    if (draft.bookingAmount > q.totalAmount) fail('bookingAmount', `The advance cannot be more than the quotation total, ${rupees(q.totalAmount)}`);
    const convert = validate(
      convertQuotationSchema,
      strip({
        bookingDate: today,
        bookingAmount: draft.bookingAmount,
        paymentMode: draft.paymentMode,
        paymentReference: draft.paymentReference,
        colour: q.colour ? undefined : item!.colours.find((c) => c.toLowerCase() === colour.toLowerCase()) ?? colour,
        expectedDeliveryDate: draft.expectedDeliveryDate ?? addDays(today, DELIVERY_DAYS),
      }),
      'create',
    );
    if (convert.expectedDeliveryDate < today) fail('expectedDeliveryDate', 'Expected delivery cannot be before today');
    const request: AiBookingRequest = { quotationId: q.id, markAccepted: status !== 'accepted', convert };
    return {
      action: 'create_booking',
      title: 'Book the quotation',
      request,
      fields: lines([
        ['Customer', q.customerName],
        ['Quotation', `${q.id} · ${rupees(q.totalAmount)}`],
        ['Car', `${q.model} ${q.variant} · ${q.colour ?? convert.colour}`],
        ...(request.markAccepted ? [['First', `Mark ${q.id} accepted (now ${status})`] as [string, string]] : []),
        ['Advance', `${rupees(convert.bookingAmount)} · ${MODE_LABEL[convert.paymentMode]}${convert.paymentReference ? ` · ${convert.paymentReference}` : ''}`],
        ['Expected delivery', day(convert.expectedDeliveryDate)],
      ]),
      warnings: [
        ...(q.leadId && !q.customerId ? ['The lead becomes a customer.'] : []),
        ...(convert.paymentMode !== 'cash' && !convert.paymentReference ? ['No payment reference: add one if you have it.'] : []),
      ],
    };
  }

  private async book(request: AiBookingRequest): Promise<string> {
    const q = await this.quotations.get(request.quotationId);
    if (q.bookingId) return q.bookingId;
    if (request.markAccepted && effectiveQuotationStatus(q, todayInIndia()) !== 'accepted') await this.quotations.setStatus(q.id, 'accepted');
    try {
      return (await this.quotations.convert(q.id, validate(convertQuotationSchema, request.convert, 'create'))).id;
    } catch (error) {
      if (!request.markAccepted || !(error instanceof HttpException)) throw error;
      throw new ConflictException(`${q.id} is now accepted, but the booking was not made: ${error.message}. Sort that out and confirm again.`);
    }
  }

  // ---------------------------------------------------------------- allocation

  private async prepareAllocation(input: unknown): Promise<PreparedAction> {
    const draft = validate(schemaOf<BookingRef>(this.actions().allocate_vehicle.fields), input, 'create');
    const booking = await this.findBooking(draft.booking, isActiveBooking, 'No confirmed or allocated booking matches');
    if (booking.invoicedOn) fail('booking', `${booking.reference} is invoiced for its car; Accounts must cancel the invoice before the car can change`);
    const options = await this.bookings.allocationOptions(booking.id);
    if (options.length === 0) fail('booking', `No ${booking.model} ${booking.variant} in ${booking.colour} is in the yard and free. Inventory must receive and inspect one first.`);
    const wantedVehicle = draft.vehicle?.trim().toUpperCase();
    const vehicle = wantedVehicle
      ? (options.find((v) => v.id === wantedVehicle) ?? fail('vehicle', `${wantedVehicle} cannot go to this booking. Free matching cars: ${options.map((v) => v.id).join(', ')}`))
      : options[0];
    if (booking.vehicleId === vehicle.id) fail('vehicle', `${vehicle.id} is already allocated to ${booking.reference}`);
    const request: AiAllocationRequest = { bookingId: booking.id, vehicleId: vehicle.id };
    return {
      action: 'allocate_vehicle',
      title: booking.vehicleId ? 'Change the car' : 'Allocate a car',
      request,
      fields: lines([
        ['Customer', booking.customerName],
        ['Booking', `${booking.reference} · ${booking.model} ${booking.variant} · ${booking.colour}`],
        ['Car', `${vehicle.id} · VIN ${vehicle.vin}${vehicle.receivedOn ? ` · in the yard since ${day(vehicle.receivedOn)}` : ''}`],
        ['Instead of', booking.vehicleId],
      ]),
      warnings: options.length > 1 && !wantedVehicle ? [`The oldest of ${options.length} matching cars.`] : [],
    };
  }

  // ---------------------------------------------------------------- invoice

  private async prepareInvoice(input: unknown): Promise<PreparedAction> {
    const draft = validate(schemaOf<BookingRef>(this.actions().issue_invoice.fields), input, 'create');
    const wanted = draft.booking.trim().toLowerCase();
    const ready = await this.invoices.invoiceable();
    let found = ready.filter((b) => [b.bookingId, b.reference].some((v) => v.toLowerCase() === wanted));
    if (found.length === 0) found = ready.filter((b) => b.customerName.toLowerCase().includes(wanted));
    if (found.length !== 1) {
      fail('booking', found.length ? `Several bookings match "${draft.booking}": ${found.map((b) => `${b.reference} (${b.customerName})`).join('; ')}. Ask which one.` : `No booking waiting for an invoice matches "${draft.booking}". It needs a car allocated, and no invoice yet.`);
    }
    const [b] = found;
    const today = todayInIndia();
    const request: CreateInvoiceRequest = validate(createInvoiceSchema, strip({ bookingId: b.bookingId, invoiceDate: draft.invoiceDate ?? today, notes: draft.notes }), 'create');
    if (request.invoiceDate! > today) fail('invoiceDate', 'The invoice date cannot be in the future');
    return {
      action: 'issue_invoice',
      title: 'Issue the invoice',
      request,
      fields: lines([
        ['Customer', b.customerName],
        ['Booking', `${b.reference} · ${b.vehicleLabel}`],
        ['Invoice total', rupees(b.totalAmount)],
        ['Already paid', rupees(b.received)],
        ['Invoice date', day(request.invoiceDate!)],
        ['Notes', request.notes],
      ]),
      warnings: [],
    };
  }

  // ---------------------------------------------------------------- delivery

  private async prepareDelivery(input: unknown): Promise<PreparedAction> {
    const draft = validate(schemaOf<BookingRef>(this.actions().mark_delivered.fields), input, 'create');
    const found = await this.findBooking(draft.booking, isActiveBooking, 'No confirmed or allocated booking matches');
    const booking = await this.bookings.detail(found.id);
    const r = booking.readiness;
    const blockers = [
      !r.vehicleAllocated && 'no car is allocated',
      r.vehicleAllocated && !r.vehicleReceived && 'the car is not in the yard yet',
      !r.fullyPaid && `${rupees(booking.outstanding)} is still to be paid`,
    ].filter(Boolean);
    if (blockers.length > 0) fail('booking', `Cannot hand over ${booking.reference}: ${blockers.join('; ')}`);
    const checks: UpdateDeliveryRequest = {
      ...(r.pdiDone ? {} : { pdiDone: true }),
      ...(r.documentsReady ? {} : { documentsReady: true }),
      ...(r.accessoriesFitted ? {} : { accessoriesFitted: true }),
    };
    const deliveredOn = draft.deliveredOn ?? todayInIndia();
    if (deliveredOn > todayInIndia()) fail('deliveredOn', 'The handover date cannot be in the future');
    if (booking.allocatedOn && deliveredOn < booking.allocatedOn) fail('deliveredOn', `The handover cannot be before the car was allocated, ${day(booking.allocatedOn)}`);
    const ticks = [checks.pdiDone && 'pre-delivery inspection done', checks.documentsReady && 'documents ready', checks.accessoriesFitted && 'accessories fitted'].filter(Boolean) as string[];
    const request: AiDeliveryRequest = {
      bookingId: booking.id,
      ...(ticks.length ? { checks: validate(updateDeliverySchema, checks, 'update') } : {}),
      deliver: validate(completeDeliverySchema, strip({ deliveredOn, notes: draft.notes }), 'create'),
    };
    return {
      action: 'mark_delivered',
      title: 'Hand over the car',
      request,
      fields: lines([
        ['Customer', booking.customerName],
        ['Booking', `${booking.reference} · ${booking.model} ${booking.variant} · ${booking.colour}`],
        ['Car', booking.vehicleId],
        ['First mark', ticks.length ? ticks.join(', ') : undefined],
        ['Handover', day(deliveredOn)],
        ['Notes', draft.notes],
      ]),
      warnings: ['Completes the sale: the booking takes no more changes and the car is sold.'],
    };
  }

  private async deliver(request: AiDeliveryRequest): Promise<string> {
    if (request.checks) await this.bookings.updateDelivery(request.bookingId, validate(updateDeliverySchema, request.checks, 'update'));
    await this.bookings.deliver(request.bookingId, validate(completeDeliverySchema, request.deliver, 'create'));
    return request.bookingId;
  }

  /** The one booking meant: by ID or reference, else by the customer's name among those that pass `filter`. */
  private async findBooking(text: string, filter: (b: BookingView) => boolean, none: string): Promise<BookingView> {
    const wanted = text.trim().toLowerCase();
    const all = await this.bookings.list();
    let found = all.filter((b) => b.id.toLowerCase() === wanted || b.reference.toLowerCase() === wanted);
    if (found.length === 0) found = all.filter((b) => filter(b) && b.customerName.toLowerCase().includes(wanted));
    if (found.length === 1) {
      if (!filter(found[0])) fail('booking', `${found[0].reference} is ${found[0].status}`);
      return found[0];
    }
    if (found.length > 1) fail('booking', `Several bookings match "${text}": ${found.map((b) => `${b.reference} (${b.customerName}, ${b.model} ${b.variant})`).join('; ')}. Ask which one.`);
    return fail('booking', `${none} "${text}". Ask for the booking reference (BK/…) or the customer's full name.`);
  }
}

/** Drops fields left out, so the schemas see only what was given. */
function strip<T extends object>(values: T): T {
  return Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined && v !== null)) as T;
}
