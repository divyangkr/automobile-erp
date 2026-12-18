import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type {
  AiPaymentRequest,
  AiRegistrationRequest,
  AiProposal,
  AuthUser,
  BookingView,
  CatalogueItem,
  CreateLeadRequest,
  CreateQuotationRequest,
  LeadSource,
  PaymentMode,
  PriceBreakdown,
} from '@erp/shared-types';
import { addDays, todayInIndia } from '../../../common/dates';
import { validate } from '../../../common/validation/schema';
import { ValidationException } from '../../../common/validation/validation.exception';
import { CrmOverviewService } from '../../crm/crm-overview.service';
import { ACTIVE_LEAD_STATUSES } from '../../crm/crm.rules';
import { CustomersService } from '../../crm/customers.service';
import { createLeadSchema, LEAD_SOURCES } from '../../crm/leads.schema';
import { LeadsService } from '../../crm/leads.service';
import { InvoicesRepository } from '../../finance/invoices.repository';
import { BookingsService } from '../../sales/bookings.service';
import { QuotationsService } from '../../sales/quotations.service';
import { isActiveBooking } from '../../sales/sales.calculations';
import { createQuotationSchema, PAYMENT_MODES, recordPaymentSchema } from '../../sales/sales.schema';
import { SalesOverviewService } from '../../sales/sales-overview.service';
import type { AiToolSpec } from '../providers/ai-provider';
import type { ActionRunner, ErpAction as Action, PreparedAction } from './action-runner';
import { CustomerMessenger } from './customer-messenger';
import { DealActions } from './deal-actions';
import { RegistrationSteps } from './registration-steps';
import { findTool } from './tool-catalogue';
import { parametersOf, schemaOf } from './tool-fields';

interface LeadDraft {
  fullName: string;
  phone?: string;
  email?: string;
  car?: string;
  source?: LeadSource;
  followUpOn?: string;
  notes?: string;
}

interface PaymentDraft {
  booking: string;
  amount: number;
  mode: PaymentMode;
  receivedOn?: string;
  reference?: string;
}

interface QuotationDraft extends Partial<Omit<PriceBreakdown, 'exShowroomPrice'>> {
  leadId?: string;
  customerId?: string;
  car: string;
  colour?: string;
  validForDays?: number;
  notes?: string;
}

/** As in the forms (QuickLeadForm, QuotationForm). */
const DEFAULT_VALIDITY_DAYS = 15;

const SOURCE_LABEL: Record<LeadSource, string> = { walk_in: 'Walk-in', phone: 'Phone', website: 'Website', oem_portal: 'Manufacturer portal', referral: 'Referral', whatsapp: 'WhatsApp' };
const MODE_LABEL: Record<PaymentMode, string> = { cash: 'Cash', upi: 'UPI', cheque: 'Cheque', bank_transfer: 'Bank transfer', card: 'Card', loan: 'Loan disbursement' };

const CHARGES: [Exclude<keyof PriceBreakdown, 'exShowroomPrice'>, string][] = [
  ['registrationCharges', 'Registration (RTO)'],
  ['insuranceCharges', 'Insurance'],
  ['accessoriesCharges', 'Accessories'],
  ['extendedWarrantyCharges', 'Extended warranty'],
  ['otherCharges', 'Other charges'],
  ['discount', 'Discount'],
];

const rupees = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;
const day = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/**
 * Adding a lead, drafting a quotation, recording a payment and registration steps (registration-steps.ts), through the same services and rules as the ERP's forms, with the forms'
 * defaults. Prices come from the catalogue, never from the model. To add an action: declare it in tool-catalogue.ts
 * (access "write"), list it on an agent, add it here and to AiProposal.
 */
@Injectable()
export class ErpActions implements ActionRunner {
  private readonly logger = new Logger(ErpActions.name);
  private readonly actions: Record<string, Action>;

  constructor(
    private readonly leads: LeadsService,
    private readonly customers: CustomersService,
    private readonly people: CrmOverviewService,
    private readonly quotations: QuotationsService,
    private readonly sales: SalesOverviewService,
    private readonly bookings: BookingsService,
    private readonly invoices: InvoicesRepository,
    private readonly messenger: CustomerMessenger,
    registrationSteps: RegistrationSteps,
    deals: DealActions,
  ) {
    this.actions = {
      add_lead: {
        guidance: 'Needs a name and a phone number or email: ask when missing, and ask which car if it was not said. An existing customer can have a new lead.',
        fields: {
          fullName: { description: 'Full name', required: true },
          phone: { description: '10-digit Indian mobile number; null if not given' },
          email: { description: 'Email; null if not given' },
          car: { description: 'Model and variant they want, e.g. "Sedan VX"; null if not known' },
          source: { description: 'How they reached the dealership; null if not said', values: LEAD_SOURCES },
          followUpOn: { description: 'First follow-up, YYYY-MM-DD; null for tomorrow' },
          notes: { description: 'Anything else the user said that matters; null if nothing', maxLength: 1000 },
        },
        prepare: (input, user) => this.prepareLead(input, user),
        apply: async (request) => (await this.leads.create(validate(createLeadSchema, request, 'create'))).id,
      },
      draft_quotation: {
        guidance:
          'Saved and sent to the customer on WhatsApp at once, without Confirm, so be sure of the person and the car first. Find the lead or customer first and give their ID (a new person needs a lead, confirmed, first). The ex-showroom price is filled in from the catalogue. Give other amounts only if the user stated them, never an estimate.',
        fields: {
          leadId: { description: 'LEAD-… when it is for a lead; null otherwise' },
          customerId: { description: 'CUS-… when it is for a customer; null otherwise' },
          car: { description: 'Model and variant, e.g. "Sedan VX"', required: true },
          colour: { description: 'Colour, if chosen; null otherwise' },
          ...Object.fromEntries(CHARGES.map(([key, label]) => [key, { description: `${label}, whole rupees; null if not stated`, amount: true as const }])),
          validForDays: { description: `Days the quotation is valid; null for ${DEFAULT_VALIDITY_DAYS}`, amount: true },
          notes: { description: 'Notes; null if none', maxLength: 1000 },
        },
        prepare: (input, user) => this.prepareQuotation(input, user),
        apply: async (request, user) => {
          const { id } = await this.quotations.create(validate(createQuotationSchema, request, 'create'));
          // Not sent (WhatsApp's 24-hour rule, no number, not allowed): it stays a draft and the card offers another way.
          if (user.permissions.includes('customers:write')) {
            await this.messenger.sendQuotation(id, user).catch((error: unknown) => this.logger.warn(`${id} not sent on WhatsApp: ${error instanceof Error ? error.message : String(error)}`));
          }
          return id;
        },
      },
      record_payment: {
        guidance:
          'Needs which booking (its reference such as BK/26-27/0015, the invoice number, or the customer\'s name as the user said it), the amount and the payment mode: ask when the amount or mode is missing. Never assume the full balance is paid.',
        fields: {
          booking: { description: 'Booking reference, invoice number or customer name', required: true, maxLength: 100 },
          amount: { description: 'Amount received, whole rupees', required: true, amount: true },
          mode: { description: 'How it was paid', required: true, values: PAYMENT_MODES },
          receivedOn: { description: 'Date received, YYYY-MM-DD; null for today' },
          reference: { description: 'UTR, cheque or receipt number; null if not given', maxLength: 100 },
        },
        prepare: (input) => this.preparePayment(input),
        apply: async (request) => {
          const { bookingId, ...payment } = request as AiPaymentRequest;
          await this.bookings.recordPayment(bookingId, validate(recordPaymentSchema, payment, 'create'));
          return bookingId;
        },
      },
      update_registration: {
        guidance: registrationSteps.guidance,
        fields: registrationSteps.fields,
        prepare: (input) => registrationSteps.prepare(input),
        apply: (request, user) => registrationSteps.apply(request as AiRegistrationRequest, user),
      },
      ...deals.actions(),
    };
  }

  spec(name: string): AiToolSpec | undefined {
    const action = this.action(name);
    return action && { name, description: `${findTool(name)!.description}. ${action.guidance}`, parameters: parametersOf(action.fields) };
  }

  async prepare(name: string, input: unknown, user: AuthUser): Promise<PreparedAction> {
    return this.require(name).prepare(input, user);
  }

  async apply(name: string, request: AiProposal['request'], user: AuthUser): Promise<string> {
    return this.require(name).apply(request, user);
  }

  private async prepareLead(input: unknown, user: AuthUser): Promise<PreparedAction> {
    const draft = validate(schemaOf<LeadDraft>(this.actions.add_lead.fields), input, 'create');
    const today = todayInIndia();
    const assignee = await this.assignee(user);
    const found = draft.car ? findCars(await this.sales.catalogue(), draft.car) : [];
    const request = await this.leads.check(
      validate(
        createLeadSchema,
        {
          fullName: draft.fullName,
          phone: draft.phone,
          email: draft.email,
          // A lead may want something the catalogue does not list, so other text is kept as said.
          modelOfInterest: found.length === 1 ? carName(found[0]) : draft.car,
          source: draft.source ?? 'walk_in',
          status: 'new',
          assignedToId: assignee?.id,
          enquiryDate: today,
          nextFollowUpOn: draft.followUpOn ?? addDays(today, 1),
          notes: draft.notes,
        } satisfies CreateLeadRequest,
        'create',
      ),
    );
    const customer = request.customerId ? await this.customers.findOne(request.customerId) : undefined;
    const open = request.phone ? (await this.leads.list()).filter((l) => l.phone === request.phone && ACTIVE_LEAD_STATUSES.includes(l.status)) : [];
    return {
      action: 'add_lead',
      title: 'New lead',
      request,
      fields: lines([
        ['Name', request.fullName],
        ['Phone', request.phone],
        ['Email', request.email],
        ['Wants', request.modelOfInterest ?? 'Not decided'],
        ['Source', SOURCE_LABEL[request.source]],
        ['Follow up', day(request.nextFollowUpOn!)],
        ['Assigned to', assignee?.fullName ?? 'Nobody yet'],
        ['Notes', request.notes],
      ]),
      warnings: [
        ...(customer ? [`This number belongs to an existing customer, ${customer.fullName}. The lead will be linked to them.`] : []),
        ...open.map((l) => `${l.fullName} already has an open lead on this number (${l.id}${l.modelOfInterest ? `, ${l.modelOfInterest}` : ''}).`),
      ],
    };
  }

  private async preparePayment(input: unknown): Promise<PreparedAction> {
    const draft = validate(schemaOf<PaymentDraft>(this.actions.record_payment.fields), input, 'create');
    const booking = await this.bookingFor(draft.booking);
    const today = todayInIndia();
    const payment = validate(recordPaymentSchema, { amount: draft.amount, mode: draft.mode, receivedOn: draft.receivedOn ?? today, reference: draft.reference }, 'create');
    // The same checks Sales makes when it saves; they run again on confirmation.
    if (!isActiveBooking(booking)) throw ValidationException.forField('booking', `Booking ${booking.reference} is ${booking.status} and takes no more payments`);
    if (payment.amount > booking.outstanding) {
      throw ValidationException.forField('amount', `The amount is more than the ${rupees(booking.outstanding)} still due on ${booking.reference}`);
    }
    if (payment.receivedOn > today) throw ValidationException.forField('receivedOn', 'The received date cannot be in the future');
    if (payment.receivedOn < booking.bookingDate) throw ValidationException.forField('receivedOn', `The received date cannot be before the booking date, ${day(booking.bookingDate)}`);
    const invoice = (await this.invoices.findAll()).find((i) => i.bookingId === booking.id && i.status === 'active');
    const left = booking.outstanding - payment.amount;
    const request: AiPaymentRequest = { bookingId: booking.id, ...payment };
    return {
      action: 'record_payment',
      title: 'Record payment',
      request,
      fields: lines([
        ['Customer', booking.customerName],
        ['Booking', `${booking.reference} · ${booking.model} ${booking.variant}`],
        ['Invoice', invoice?.invoiceNumber],
        ['Amount', rupees(payment.amount)],
        ['Mode', MODE_LABEL[payment.mode]],
        ['Received on', day(payment.receivedOn)],
        ['Reference', payment.reference],
        ['Still due after this', left > 0 ? rupees(left) : 'Nothing: paid in full'],
      ]),
      warnings: [...(payment.mode !== 'cash' && !payment.reference ? ['No transaction reference: add one if you have it.'] : [])],
    };
  }

  /** The one booking meant: by ID, reference or invoice, else by the customer's name among bookings still owing. */
  private async bookingFor(text: string): Promise<BookingView> {
    const wanted = text.trim().toLowerCase();
    const all = await this.bookings.list();
    const invoice = (await this.invoices.findAll()).find((i) => i.status === 'active' && [i.id, i.invoiceNumber].some((v) => v.toLowerCase() === wanted));
    let found = all.filter((b) => b.id.toLowerCase() === wanted || b.reference.toLowerCase() === wanted || b.id === invoice?.bookingId);
    if (found.length === 0) found = all.filter((b) => isActiveBooking(b) && b.outstanding > 0 && b.customerName.toLowerCase().includes(wanted));
    if (found.length === 1) return found[0];
    if (found.length > 1) {
      throw ValidationException.forField('booking', `Several bookings match "${text}": ${found.map((b) => `${b.reference} (${b.customerName}, ${rupees(b.outstanding)} due)`).join('; ')}. Ask which one.`);
    }
    throw ValidationException.forField('booking', `No booking with a balance matches "${text}". Ask for the booking reference (BK/…), the invoice number or the customer's full name.`);
  }

  private async prepareQuotation(input: unknown, user: AuthUser): Promise<PreparedAction> {
    const draft = validate(schemaOf<QuotationDraft>(this.actions.draft_quotation.fields), input, 'create');
    const items = await this.sales.catalogue();
    const found = findCars(items, draft.car);
    if (found.length !== 1) {
      const options = (found.length > 0 ? found : items).map(carName).join(', ');
      throw ValidationException.forField('car', `${found.length > 0 ? 'Several cars match' : 'No car on sale matches'} "${draft.car}". Ask which one: ${options}`);
    }
    const [car] = found;
    const colour = draft.colour && car.colours.find((c) => c.toLowerCase() === draft.colour!.toLowerCase());
    if (draft.colour && !colour) throw ValidationException.forField('colour', `${carName(car)} does not come in "${draft.colour}". Colours: ${car.colours.join(', ')}`);

    const today = todayInIndia();
    const assignee = await this.assignee(user);
    const request: CreateQuotationRequest = validate(
      createQuotationSchema,
      {
        leadId: draft.leadId,
        customerId: draft.customerId,
        salesExecutiveId: assignee?.id,
        model: car.model,
        variant: car.variant,
        colour,
        exShowroomPrice: car.exShowroomPrice,
        ...(Object.fromEntries(CHARGES.map(([key]) => [key, draft[key] ?? 0])) as Omit<PriceBreakdown, 'exShowroomPrice'>),
        quotationDate: today,
        validUntil: addDays(today, draft.validForDays ?? DEFAULT_VALIDITY_DAYS),
        status: 'draft',
        notes: draft.notes,
      } satisfies CreateQuotationRequest,
      'create',
    );
    const { totalAmount } = await this.quotations.check(request);
    const person = request.customerId ? await this.customers.findOne(request.customerId) : await this.leads.get(request.leadId!);
    const zero = CHARGES.filter(([key]) => ['registrationCharges', 'insuranceCharges'].includes(key) && request[key] === 0).map(([, label]) => label);
    return {
      action: 'draft_quotation',
      title: 'Quotation',
      request,
      fields: lines([
        ['For', [person.fullName, person.phone].filter(Boolean).join(' · ')],
        ['Car', carName(car)],
        ['Colour', colour ?? 'Not decided'],
        ['Ex-showroom price', rupees(car.exShowroomPrice)],
        ...CHARGES.map(([key, label]): [string, string | undefined] => [label, request[key] > 0 ? `${key === 'discount' ? '−' : ''}${rupees(request[key])}` : undefined]),
        ['Total', rupees(totalAmount)],
        ['Valid until', day(request.validUntil)],
        ['Sales executive', assignee?.fullName ?? 'Nobody yet'],
        ['Notes', request.notes],
      ]),
      warnings: [
        ...(zero.length > 0 ? [`Not included: ${zero.join(', ')}.`] : []),
        ...(car.available < 1 ? ['None free to book right now.'] : []),
      ],
    };
  }

  /** The user, when they are a sales executive who can be given work; as the forms preselect. */
  private async assignee(user: AuthUser) {
    return (await this.people.salesExecutives()).find((e) => e.id === user.employeeId && e.assignable);
  }

  private action(name: string): Action | undefined {
    return Object.hasOwn(this.actions, name) ? this.actions[name] : undefined;
  }

  private require(name: string): Action {
    const action = this.action(name);
    if (!action) throw new NotFoundException(`"${name}" is not available yet`);
    return action;
  }
}

const carName = (c: Pick<CatalogueItem, 'model' | 'variant'>) => `${c.model} ${c.variant}`;

/** The car with exactly this name, else every car whose name has all the words. */
export function findCars(items: CatalogueItem[], text: string): CatalogueItem[] {
  const wanted = text.toLowerCase().split(/[\s,]+/).filter(Boolean);
  const exact = items.filter((c) => carName(c).toLowerCase() === wanted.join(' '));
  if (exact.length > 0) return exact;
  return items.filter((c) => {
    const words = carName(c).toLowerCase().split(' ');
    return wanted.every((w) => words.includes(w));
  });
}

function lines(rows: [string, string | undefined][]): AiProposal['fields'] {
  return rows.flatMap(([label, value]) => (value ? [{ label, value }] : []));
}
