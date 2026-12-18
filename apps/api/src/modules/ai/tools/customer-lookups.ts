import { Injectable, NotFoundException } from '@nestjs/common';
import type { BookingView, CatalogueItem, QuotationView, VehicleVariant } from '@erp/shared-types';
import { addDays, todayInIndia } from '../../../common/dates';
import { validate } from '../../../common/validation/schema';
import { ValidationException } from '../../../common/validation/validation.exception';
import { CrmOverviewService } from '../../crm/crm-overview.service';
import { ACTIVE_LEAD_STATUSES } from '../../crm/crm.rules';
import { CustomersRepository } from '../../crm/customers.repository';
import { LeadsRepository } from '../../crm/leads.repository';
import { TestDrivesRepository } from '../../crm/test-drives.repository';
import { VariantsRepository } from '../../inventory/variants.repository';
import { VehiclesRepository } from '../../inventory/vehicles.repository';
import { RegistrationsService } from '../../registrations/registrations.service';
import { BookingsService } from '../../sales/bookings.service';
import { QuotationsService } from '../../sales/quotations.service';
import { SalesOverviewService } from '../../sales/sales-overview.service';
import type { AiToolSpec } from '../providers/ai-provider';
import { findCars } from './erp-actions';
import { parametersOf, schemaOf, type ToolField } from './tool-fields';

const BODY_TYPES = ['suv', 'sedan', 'hatchback', 'mpv'] as const;

const CATALOGUE_FIELDS: Record<string, ToolField> = {
  search: { description: 'Model, variant, fuel, gearbox or colour, e.g. "EV" or "automatic"; null for every car' },
  bodyType: { description: 'Only this body type; null for all', values: BODY_TYPES },
};

const QUOTATION_FIELDS: Record<string, ToolField> = {
  car: { description: 'Model and variant exactly as in car_catalogue, e.g. "Sedan VX"', required: true },
  colour: { description: 'Colour, if they chose one; null otherwise' },
};

/** As the staff form. */
const VALIDITY_DAYS = 15;

/**
 * What the agents may look up for a customer on WhatsApp, kept apart from the staff lookups (which see everyone):
 * - car_catalogue: the dealership's cars, open to anyone (no stock counts or costs).
 * - my_records: only the records of the number the message came from. The number is never an input, so nobody can
 *   ask for somebody else's records.
 * And the one thing they may save there, without staff: send_quotation, for the same number only, always at the
 * catalogue price. The model chooses the car and colour, never an amount.
 */
@Injectable()
export class CustomerLookups {
  constructor(
    private readonly catalogue: SalesOverviewService,
    private readonly variants: VariantsRepository,
    private readonly customers: CustomersRepository,
    private readonly leads: LeadsRepository,
    private readonly bookings: BookingsService,
    private readonly registrations: RegistrationsService,
    private readonly testDrives: TestDrivesRepository,
    private readonly vehicles: VehiclesRepository,
    private readonly quotations: QuotationsService,
    private readonly people: CrmOverviewService,
  ) {}

  specs(): AiToolSpec[] {
    return [
      {
        name: 'car_catalogue',
        description:
          'The cars the dealership sells: model, variant, body type, fuel, gearbox, colours, engine, mileage, seats, indicative ex-showroom price, and whether one is in stock now.',
        parameters: parametersOf(CATALOGUE_FIELDS),
      },
      {
        name: 'my_records',
        description:
          "The records of the person writing, found by their WhatsApp number: their enquiry, test drives, bookings (car, status, expected delivery, amount paid and balance) and registration. Never anyone else's.",
        parameters: parametersOf({}),
      },
      {
        name: 'send_quotation',
        description:
          'Makes a quotation for the person writing, at the catalogue ex-showroom price, and records it as sent. Use it when they ask for a quotation or price quote for a car they have chosen; ask which variant first if unclear. Then give them the quotation in your reply.',
        parameters: parametersOf(QUOTATION_FIELDS),
      },
    ];
  }

  /** `contact` is the WhatsApp number (E.164) of the conversation, never something the model chose. */
  async run(name: string, input: unknown, contact: string): Promise<unknown> {
    if (name === 'car_catalogue') return this.cars(validate(schemaOf<{ search?: string; bodyType?: string }>(CATALOGUE_FIELDS), input, 'create'));
    if (name === 'my_records') return this.records(contact);
    if (name === 'send_quotation') return this.quote(validate(schemaOf<{ car: string; colour?: string }>(QUOTATION_FIELDS), input, 'create'), contact);
    throw new NotFoundException(`"${name}" is not available here`);
  }

  /** A quotation at the catalogue price, as sent. The same one asked for again is given again, not made twice. */
  private async quote({ car: wanted, colour: wantedColour }: { car: string; colour?: string }, contact: string) {
    const mobile = /^\+91([6-9]\d{9})$/.exec(contact)?.[1];
    const [customers, leads, items] = await Promise.all([this.customers.findAll(), this.leads.findAll(), this.catalogue.catalogue()]);
    const customer = mobile ? customers.find((c) => c.phone === mobile) : undefined;
    const lead = leads
      .filter((l) => ACTIVE_LEAD_STATUSES.includes(l.status) && ((mobile && l.phone === mobile) || (customer && l.customerId === customer.id)))
      .sort((a, b) => b.enquiryDate.localeCompare(a.enquiryDate))[0];
    if (!customer && !lead) throw ValidationException.forField('car', 'This number has no enquiry yet, so no quotation can be made. Offer to have the team send one.');

    const found = findCars(items, wanted);
    if (found.length !== 1) {
      throw ValidationException.forField('car', `${found.length > 0 ? 'Several cars match' : 'No car matches'} "${wanted}". Ask which one: ${(found.length > 0 ? found : items).map((c) => `${c.model} ${c.variant}`).join(', ')}`);
    }
    const [car] = found;
    const colour = wantedColour && car.colours.find((c) => c.toLowerCase() === wantedColour.toLowerCase());
    if (wantedColour && !colour) throw ValidationException.forField('colour', `It does not come in "${wantedColour}". Colours: ${car.colours.join(', ')}`);

    const today = todayInIndia();
    const whose = { leadId: lead?.id, customerId: lead ? lead.customerId : customer?.id };
    const same = (await this.quotations.list()).find(
      (q) =>
        q.status === 'sent' &&
        q.quotationDate === today &&
        ((whose.leadId && q.leadId === whose.leadId) || (whose.customerId && q.customerId === whose.customerId)) &&
        q.model === car.model &&
        q.variant === car.variant &&
        q.colour === (colour || undefined) &&
        q.totalAmount === car.exShowroomPrice,
    );
    const executive = (await this.people.salesExecutives()).find((e) => e.id === lead?.assignedToId && e.assignable);
    const quotation =
      same ??
      (await this.quotations.create({
        ...(whose.leadId ? { leadId: whose.leadId } : {}),
        ...(whose.customerId ? { customerId: whose.customerId } : {}),
        ...(executive ? { salesExecutiveId: executive.id } : {}),
        ...(colour ? { colour } : {}),
        model: car.model,
        variant: car.variant,
        exShowroomPrice: car.exShowroomPrice,
        registrationCharges: 0,
        insuranceCharges: 0,
        accessoriesCharges: 0,
        extendedWarrantyCharges: 0,
        otherCharges: 0,
        discount: 0,
        quotationDate: today,
        validUntil: addDays(today, VALIDITY_DAYS),
        status: 'sent',
        notes: 'Sent on WhatsApp by the AI.',
      }));
    return { quotation: quotationRow(quotation), inStockNow: car.inStock > 0 };
  }

  private async cars({ search, bodyType }: { search?: string; bodyType?: string }) {
    const [items, variants] = await Promise.all([this.catalogue.catalogue(), this.variants.findAll()]);
    const byId = new Map(variants.map((v) => [v.id, v]));
    const words = (search ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    const found = items
      .map((c) => ({ c, v: byId.get(c.variantId) }))
      .filter(({ v }) => v?.active !== false)
      .filter(({ v }) => !bodyType || v?.bodyType === bodyType)
      .filter(({ c, v }) => {
        const text = [c.model, c.variant, c.fuelType, c.transmission, v?.bodyType, ...c.colours].join(' ').toLowerCase();
        return words.every((w) => text.includes(w));
      });
    return { total: found.length, cars: found.map(({ c, v }) => carRow(c, v)) };
  }

  private async records(contact: string) {
    const mobile = /^\+91([6-9]\d{9})$/.exec(contact)?.[1];
    if (!mobile) return { found: false, note: 'Only Indian mobile numbers can be matched to records.' };
    const [customers, leads] = await Promise.all([this.customers.findAll(), this.leads.findAll()]);
    const customer = customers.find((c) => c.phone === mobile);
    const myLeads = leads.filter((l) => l.phone === mobile);
    if (!customer && myLeads.length === 0) return { found: false, note: 'No records for this WhatsApp number.' };

    const today = todayInIndia();
    const [bookings, drives, vehicles] = await Promise.all([
      customer ? this.bookings.list({ customerId: customer.id }) : Promise.resolve([] as BookingView[]),
      this.testDrives.findAll(),
      this.vehicles.findAll(),
    ]);
    const leadIds = new Set(myLeads.map((l) => l.id));
    const carOf = (id: string) => vehicles.find((v) => v.id === id);
    const enquiry = myLeads.filter((l) => ACTIVE_LEAD_STATUSES.includes(l.status)).sort((a, b) => b.enquiryDate.localeCompare(a.enquiryDate))[0];
    const shown = bookings.filter((b) => b.status !== 'cancelled').sort((a, b) => b.bookingDate.localeCompare(a.bookingDate)).slice(0, 5);
    return {
      found: true,
      name: customer?.fullName ?? enquiry?.fullName ?? myLeads[0]?.fullName,
      ...(enquiry && { openEnquiry: { since: enquiry.enquiryDate, interestedIn: enquiry.modelOfInterest } }),
      upcomingTestDrives: drives
        .filter((t) => t.status === 'scheduled' && t.scheduledOn >= today && ((customer && t.customerId === customer.id) || (t.leadId && leadIds.has(t.leadId))))
        .map((t) => ({ on: t.scheduledOn, at: t.scheduledTime, car: carOf(t.vehicleId) && `${carOf(t.vehicleId)!.model} ${carOf(t.vehicleId)!.variant}` })),
      bookings: await Promise.all(shown.map((b) => this.bookingRow(b))),
    };
  }

  private async bookingRow(b: BookingView) {
    const registration = (await this.registrations.list({ bookingId: b.id }))[0];
    return {
      reference: b.reference,
      car: `${b.model} ${b.variant} in ${b.colour}`,
      bookedOn: b.bookingDate,
      status: b.status === 'completed' ? 'delivered' : b.status === 'allocated' ? 'car allotted, preparing for delivery' : 'waiting for a car to be allotted',
      ...(b.status !== 'completed' && { expectedDelivery: b.expectedDeliveryDate }),
      ...(b.completedOn && { deliveredOn: b.completedOn }),
      amountPayable: b.payable,
      paid: b.received,
      balance: b.outstanding,
      ...(registration && {
        registration: {
          stage: registration.stage,
          ...(registration.registrationNumber && { number: registration.registrationNumber }),
          rcReceived: Boolean(registration.rcReceivedOn),
        },
      }),
    };
  }
}

function quotationRow(q: QuotationView) {
  return {
    number: q.id,
    for: q.customerName,
    car: `${q.model} ${q.variant}`,
    colour: q.colour ?? 'not decided',
    exShowroomPrice: q.exShowroomPrice,
    total: q.totalAmount,
    date: q.quotationDate,
    validUntil: q.validUntil,
    notIncluded: 'registration (RTO), insurance, accessories; any discount or exchange value is agreed with the team',
  };
}

function carRow(c: CatalogueItem, v: VehicleVariant | undefined) {
  return {
    car: `${c.model} ${c.variant}`,
    bodyType: v?.bodyType,
    fuel: c.fuelType,
    gearbox: c.transmission,
    colours: c.colours,
    engine: v?.engine,
    powerBhp: v?.powerBhp,
    mileage: v?.mileage,
    seats: v?.seatingCapacity,
    indicativeExShowroomPrice: c.exShowroomPrice,
    inStockNow: c.inStock > 0,
  };
}
