import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  BookingDetail,
  ConvertQuotationRequest,
  CreateQuotationRequest,
  Customer,
  Lead,
  Quotation,
  QuotationStatus,
  QuotationView,
} from '@erp/shared-types';
import { assertExists } from '../../common/data/crud.service';
import { addDays, todayInIndia } from '../../common/dates';
import { ValidationException } from '../../common/validation/validation.exception';
import { assertNotAfter, assertNotBefore, assertNotCleared, byId, leadsMadeInterested } from '../crm/crm.rules';
import { CustomersRepository } from '../crm/customers.repository';
import { LeadsRepository } from '../crm/leads.repository';
import { LeadsService } from '../crm/leads.service';
import { EmployeesRepository } from '../employees/employees.repository';
import { assertActiveEmployee } from '../employees/employees.rules';
import { VariantsRepository } from '../inventory/variants.repository';
import { VehiclesRepository } from '../inventory/vehicles.repository';
import { BookingsRepository } from './bookings.repository';
import { BookingsService } from './bookings.service';
import { QuotationsRepository } from './quotations.repository';
import { catalogue, effectiveQuotationStatus, leadsWonByBooking, QUOTATION_TRANSITIONS, sameVariant, totalOf } from './sales.calculations';
import type { QuotationQuery } from './sales.schema';

type QuotationFields = Omit<CreateQuotationRequest, 'status'>;

/** Longest validity a quotation may have, in days. */
export const MAX_VALIDITY_DAYS = 90;

/**
 * Quotations. Rules:
 * - every quotation belongs to an existing customer, or to an open lead not yet a customer (booking it makes the
 *   customer, as "Convert to customer" does), and quotes a model and variant on sale (Inventory catalogue);
 * - the total is worked out here from the price breakdown and must be positive;
 * - only draft and sent quotations can be edited; status changes follow QUOTATION_TRANSITIONS;
 * - only an accepted quotation, not yet booked, can become a booking, and only while a vehicle of that variant
 *   is in stock or on its way without already being promised to another booking.
 */
@Injectable()
export class QuotationsService {
  constructor(
    private readonly quotations: QuotationsRepository,
    private readonly bookingsRepo: BookingsRepository,
    private readonly bookings: BookingsService,
    private readonly customers: CustomersRepository,
    private readonly vehicles: VehiclesRepository,
    private readonly employees: EmployeesRepository,
    private readonly variants: VariantsRepository,
    private readonly leads: LeadsRepository,
    private readonly leadsService: LeadsService,
  ) {}

  async list(query: QuotationQuery = {}): Promise<QuotationView[]> {
    const [quotations, customers, leads] = await Promise.all([this.quotations.findAll(), this.customers.findAll(), this.leads.findAll()]);
    const customerMap = byId(customers);
    const leadMap = byId(leads);
    const today = todayInIndia();
    const term = query.search?.toLowerCase();
    const digits = term?.replace(/\D/g, '') ?? '';
    return quotations
      .map((q) => this.view(q, q.customerId ? customerMap.get(q.customerId) : undefined, q.leadId ? leadMap.get(q.leadId) : undefined, today))
      .filter((q) => !query.status || q.status === query.status)
      .filter((q) => !query.customerId || q.customerId === query.customerId)
      .filter((q) => !query.leadId || q.leadId === query.leadId)
      .filter(
        (q) =>
          !term ||
          [q.id, q.customerName, `${q.model} ${q.variant}`, q.colour].some((v) => v?.toLowerCase().includes(term)) ||
          (digits.length >= 3 && Boolean(q.customerPhone?.includes(digits))),
      )
      .sort((a, b) => b.quotationDate.localeCompare(a.quotationDate) || b.id.localeCompare(a.id));
  }

  async get(id: string): Promise<QuotationView> {
    const quotation = await this.getRecord(id);
    const [customer, lead] = await Promise.all([
      quotation.customerId ? this.customers.findById(quotation.customerId) : undefined,
      quotation.leadId ? this.leads.findById(quotation.leadId) : undefined,
    ]);
    return this.view(quotation, customer, lead, todayInIndia());
  }

  /** The rules for a new quotation, without saving it. Returns it with its customer, fuel type and total. */
  async check({ status: _status, ...fields }: CreateQuotationRequest) {
    const checked = await this.checkFields(fields);
    await assertActiveEmployee(this.employees, fields.salesExecutiveId, 'salesExecutiveId');
    return checked;
  }

  async create(input: CreateQuotationRequest): Promise<QuotationView> {
    const { status = 'draft' } = input;
    const checked = await this.check(input);
    const created = await this.quotations.create({ ...checked, status });
    if (status === 'sent') await this.markLeadsInterested(created);
    return this.get(created.id);
  }

  async update(id: string, changes: Partial<QuotationFields>): Promise<QuotationView> {
    const quotation = await this.getRecord(id);
    if (quotation.status !== 'draft' && quotation.status !== 'sent') {
      throw ValidationException.forField('status', `A ${quotation.status} quotation cannot be edited`);
    }
    if ('customerId' in changes || 'leadId' in changes) {
      throw ValidationException.forField('customerId', 'A quotation stays with its customer or lead');
    }
    assertNotCleared(changes, ['model', 'variant', 'quotationDate', 'validUntil', 'exShowroomPrice']);
    const merged = { ...quotation, ...changes } as Quotation;
    const checked = await this.checkFields(merged);
    await assertActiveEmployee(this.employees, changes.salesExecutiveId, 'salesExecutiveId', quotation.salesExecutiveId);
    await this.quotations.update(id, { ...changes, customerId: checked.customerId, fuelType: checked.fuelType, totalAmount: checked.totalAmount });
    return this.get(id);
  }

  async setStatus(id: string, status: QuotationStatus): Promise<QuotationView> {
    const quotation = await this.getRecord(id);
    const current = effectiveQuotationStatus(quotation, todayInIndia());
    if (!QUOTATION_TRANSITIONS[current].includes(status)) {
      const hint = current === 'expired' ? ' Extend "Valid until" to revive it.' : '';
      throw ValidationException.forField('status', `A ${current} quotation cannot be marked ${status}.${hint}`);
    }
    await this.quotations.update(id, { status });
    if (status === 'sent') await this.markLeadsInterested(quotation);
    return this.get(id);
  }

  /** CRM: sending a quotation makes its lead, and the customer's New or Contacted enquiries, Interested. */
  private async markLeadsInterested(quotation: Pick<Quotation, 'customerId' | 'leadId' | 'quotationDate'>): Promise<void> {
    const leads = leadsMadeInterested(await this.leads.findAll(), {
      leadId: quotation.leadId,
      customerId: quotation.customerId,
      date: quotation.quotationDate,
    });
    for (const lead of leads) await this.leads.update(lead.id, { status: 'interested' });
  }

  /** Accepted quotation → booking, plus the booking-amount payment. */
  async convert(id: string, input: ConvertQuotationRequest): Promise<BookingDetail> {
    const quotation = await this.getRecord(id);
    const today = todayInIndia();
    if (quotation.bookingId) {
      const booking = await this.bookingsRepo.findById(quotation.bookingId);
      throw new ConflictException(`This quotation is already booked as ${booking?.reference ?? quotation.bookingId}`);
    }
    const status = effectiveQuotationStatus(quotation, today);
    if (status !== 'accepted') {
      throw ValidationException.forField('status', `Only an accepted quotation can be booked; this one is ${status}`);
    }

    const colour = quotation.colour ?? input.colour;
    if (!colour) throw ValidationException.forField('colour', 'Choose the colour for the booking');
    const bookingDate = input.bookingDate ?? today;
    assertNotAfter(bookingDate, today, 'bookingDate', 'The booking date cannot be in the future');
    assertNotBefore(bookingDate, quotation.quotationDate, 'bookingDate', 'The booking date cannot be before the quotation date');
    assertNotBefore(input.expectedDeliveryDate, bookingDate, 'expectedDeliveryDate', 'Expected delivery cannot be before the booking date');
    if (input.bookingAmount > quotation.totalAmount) {
      throw ValidationException.forField('bookingAmount', 'The booking advance cannot be more than the quotation total');
    }
    await assertActiveEmployee(this.employees, input.salesExecutiveId, 'salesExecutiveId', quotation.salesExecutiveId);

    // Availability: in stock, awaiting inspection or on its way, not already promised to other waiting bookings.
    const item = catalogue(await this.variants.findAll(), await this.vehicles.findAll(), await this.bookingsRepo.findAll()).find((c) =>
      sameVariant(c, quotation),
    );
    if (!item || item.available < 1) {
      throw ValidationException.forField(
        'status',
        `No ${quotation.model} ${quotation.variant} is in stock or on its way that is not already promised to another booking` +
          (item
            ? ` (${item.inStock} in stock, ${item.awaitingInspection} awaiting inspection, ${item.inTransit} in transit, ${item.waitingBookings} bookings waiting)`
            : ''),
      );
    }

    // A lead's quotation: booking it makes the lead a customer (an existing one with the same phone is reused).
    const customerId = quotation.customerId ?? (await this.leadsService.convert(quotation.leadId!, {})).customer.id;
    const booking = await this.bookings.createFromQuotation({ ...quotation, customerId }, { ...input, bookingDate, colour });
    await this.quotations.update(id, { bookingId: booking.id, customerId, ...(quotation.colour ? {} : { colour }) });
    // CRM: the quotation's lead, and the customer's open enquiry for this model, are won.
    const leads = await this.leads.findAll();
    const won = leadsWonByBooking(leads, booking);
    const own = leads.find((lead) => lead.id === quotation.leadId);
    if (own && !won.includes(own)) won.push(own);
    for (const lead of won) {
      await this.leads.update(lead.id, { status: 'converted', customerId, convertedOn: booking.bookingDate });
    }
    return this.bookings.detail(booking.id);
  }

  /** Admin only. A quotation that became a booking is kept. */
  async remove(id: string): Promise<void> {
    const quotation = await this.getRecord(id);
    if (quotation.bookingId) throw new ConflictException('This quotation became a booking, so it is kept as its record');
    await this.quotations.delete(id);
  }

  // ---------------------------------------------------------------- helpers

  private async getRecord(id: string): Promise<Quotation> {
    const quotation = await this.quotations.findById(id);
    if (!quotation) throw new NotFoundException(`Quotation ${id} was not found`);
    return quotation;
  }

  /** Checks references, dates, the variant and the total. Returns the fields plus fuel type and total. */
  private async checkFields<T extends QuotationFields>(fields: T): Promise<T & Pick<Quotation, 'customerId' | 'fuelType' | 'totalAmount'>> {
    if (!fields.customerId && !fields.leadId) throw ValidationException.forField('customerId', 'Choose a customer');
    await assertExists(this.customers, fields.customerId, 'customerId', 'Customer');
    let customerId = fields.customerId;
    if (fields.leadId) {
      const lead = await this.leads.findById(fields.leadId);
      if (!lead) throw ValidationException.forField('leadId', `Lead ${fields.leadId} does not exist`);
      if (lead.status === 'lost') throw ValidationException.forField('leadId', 'A lost lead cannot be quoted. Reopen it first');
      if (customerId && lead.customerId && lead.customerId !== customerId) {
        throw ValidationException.forField('customerId', 'The lead belongs to a different customer');
      }
      customerId ??= lead.customerId;
    }
    await assertExists(this.employees, fields.salesExecutiveId ?? undefined, 'salesExecutiveId', 'Employee');
    const today = todayInIndia();
    assertNotAfter(fields.quotationDate, today, 'quotationDate', 'The quotation date cannot be in the future');
    assertNotBefore(fields.validUntil, fields.quotationDate, 'validUntil', '"Valid until" cannot be before the quotation date');
    if (fields.validUntil > addDays(fields.quotationDate, MAX_VALIDITY_DAYS)) {
      throw ValidationException.forField('validUntil', `A quotation can be valid for at most ${MAX_VALIDITY_DAYS} days`);
    }

    const item = catalogue(await this.variants.findAll(), [], []).find((c) => sameVariant(c, fields));
    if (!item) {
      throw ValidationException.forField('variant', `${fields.model} ${fields.variant} is not an active variant in the vehicle catalogue`);
    }
    const totalAmount = totalOf(fields);
    if (totalAmount < 1) throw ValidationException.forField('discount', 'The discount cannot be more than the price');
    return { ...fields, customerId, fuelType: item.fuelType, totalAmount };
  }

  private view(quotation: Quotation, customer: Customer | undefined, lead: Lead | undefined, today: string): QuotationView {
    return {
      ...quotation,
      status: effectiveQuotationStatus(quotation, today),
      customerName: customer?.fullName ?? lead?.fullName ?? quotation.customerId ?? quotation.leadId ?? '',
      customerPhone: customer?.phone ?? lead?.phone,
    };
  }
}
