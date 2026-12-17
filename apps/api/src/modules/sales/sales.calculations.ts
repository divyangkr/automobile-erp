import type {
  AppliedGstRate,
  Booking,
  BookingJourney,
  BookingAccount,
  BookingStatus,
  CatalogueItem,
  DeliveryReadiness,
  HandoverStatus,
  IsoDate,
  Lead,
  Payment,
  PriceBreakdown,
  Quotation,
  QuotationStatus,
  GstRate,
  Vehicle,
  VehicleVariant,
} from '@erp/shared-types';
import { addDays, daysBetween } from '../../common/dates';
import { ACTIVE_LEAD_STATUSES } from '../crm/crm.rules';
import { rateFor, taxSplit } from '../finance/gst';

/**
 * Sales business rules as pure functions, unit-tested in test/sales.spec.ts.
 * Pricing and tax are demonstrative, not an Indian tax engine: GST comes from the illustrative rate table in
 * Finance (finance/gst.ts). See docs/architecture.md, "Sales" and "Finance".
 */

/** Bookings that are still in progress. Only these can take payments, a vehicle or delivery steps. */
export const ACTIVE_BOOKING_STATUSES: readonly BookingStatus[] = ['confirmed', 'allocated'];

export const PRICE_FIELDS = [
  'exShowroomPrice',
  'registrationCharges',
  'insuranceCharges',
  'accessoriesCharges',
  'extendedWarrantyCharges',
  'otherCharges',
  'discount',
] as const satisfies readonly (keyof PriceBreakdown)[];

/** On-road total the customer pays. */
export function totalOf(price: PriceBreakdown): number {
  return (
    price.exShowroomPrice +
    price.registrationCharges +
    price.insuranceCharges +
    price.accessoriesCharges +
    price.extendedWarrantyCharges +
    price.otherCharges -
    price.discount
  );
}

export function adjustmentsTotal(booking: Pick<Booking, 'adjustments'>): number {
  return (booking.adjustments ?? []).reduce((sum, a) => sum + a.amount, 0);
}

/**
 * What the dealership sells, including GST: vehicle, accessories and warranty, less discount, plus any
 * adjustments. Registration and insurance are collected on behalf of the RTO and the insurer, so they are not
 * the dealership's sale.
 */
export function saleValueOf(booking: PriceBreakdown & Pick<Booking, 'adjustments'>): number {
  return (
    booking.exShowroomPrice +
    booking.accessoriesCharges +
    booking.extendedWarrantyCharges -
    booking.discount +
    adjustmentsTotal(booking)
  );
}

/** GST and cess contained in the sale value, at the vehicle's rate from the GST rate table. */
export function gstIncluded(saleValue: number, rate: Pick<AppliedGstRate, 'gstRate' | 'cessRate'>): number {
  const split = taxSplit(saleValue, rate);
  return split.gst + split.cess;
}

/** Revenue excluding GST and cess, as shown on the Dashboard and in Sales. */
export function revenueOf(booking: PriceBreakdown & Pick<Booking, 'adjustments'>, rate: Pick<AppliedGstRate, 'gstRate' | 'cessRate'>): number {
  return taxSplit(saleValueOf(booking), rate).taxable;
}

/** The GST rate for a booking's vehicle (by model and fuel type). */
export function bookingRate(booking: Pick<Booking, 'model' | 'fuelType'>, rates: GstRate[]): AppliedGstRate {
  return rateFor(rates, booking.model, booking.fuelType);
}

// ---------------------------------------------------------------- quotations

/** Draft and sent quotations past their validity read as expired. */
export function effectiveQuotationStatus(quotation: Pick<Quotation, 'status' | 'validUntil'>, today: IsoDate): QuotationStatus {
  if ((quotation.status === 'draft' || quotation.status === 'sent') && quotation.validUntil < today) return 'expired';
  return quotation.status;
}

/** Status changes a user may make, from the effective status. */
export const QUOTATION_TRANSITIONS: Record<QuotationStatus, readonly QuotationStatus[]> = {
  draft: ['sent', 'accepted', 'rejected', 'expired'],
  sent: ['accepted', 'rejected', 'expired'],
  accepted: [],
  rejected: [],
  expired: [],
};

// ---------------------------------------------------------------- bookings

/**
 * The customer's open enquiries that a new booking answers: active leads linked to the customer, made on or before
 * the booking date, for the booked model (or with no model given). They become converted, so CRM and the Dashboard
 * do not count the same demand as an open lead and a booking.
 */
export function leadsWonByBooking(leads: Lead[], booking: Pick<Booking, 'customerId' | 'model' | 'bookingDate'>): Lead[] {
  const model = booking.model.toLowerCase();
  return leads.filter(
    (lead) =>
      lead.customerId === booking.customerId &&
      ACTIVE_LEAD_STATUSES.includes(lead.status) &&
      lead.enquiryDate <= booking.bookingDate &&
      (!lead.modelOfInterest?.trim() || lead.modelOfInterest.trim().toLowerCase().startsWith(model)),
  );
}

/**
 * The lead a booking came from: a confirmed lead of the same customer, enquired on or before the booking and for the
 * same model (or none noted). One confirmed on the booking day wins; otherwise the latest enquiry.
 */
export function leadOfBooking(leads: Lead[], booking: Pick<Booking, 'customerId' | 'model' | 'bookingDate'>): Lead | undefined {
  const model = booking.model.toLowerCase();
  const matches = leads
    .filter(
      (lead) =>
        lead.status === 'converted' &&
        lead.customerId === booking.customerId &&
        lead.enquiryDate <= booking.bookingDate &&
        (!lead.modelOfInterest?.trim() || lead.modelOfInterest.trim().toLowerCase().startsWith(model)),
    )
    .sort((a, b) => Number(b.convertedOn === booking.bookingDate) - Number(a.convertedOn === booking.bookingDate) || b.enquiryDate.localeCompare(a.enquiryDate));
  return matches[0];
}

export function isActiveBooking(booking: Pick<Booking, 'status'>): boolean {
  return ACTIVE_BOOKING_STATUSES.includes(booking.status);
}

export function bookingAccount(booking: Booking, payments: Payment[]): BookingAccount {
  const payable = booking.totalAmount + adjustmentsTotal(booking);
  const received = payments.filter((p) => p.bookingId === booking.id).reduce((sum, p) => sum + p.amount, 0);
  return { payable, received, outstanding: Math.max(payable - received, 0) };
}

/** Indian financial year of a date, as "26-27" (April to March). */
export function financialYear(date: IsoDate): string {
  const year = Number(date.slice(0, 4));
  const start = Number(date.slice(5, 7)) >= 4 ? year : year - 1;
  return `${String(start).slice(2)}-${String(start + 1).slice(2)}`;
}

/** Next booking reference for the date's financial year: "BK/26-27/0021". */
export function nextBookingReference(bookingDate: IsoDate, existing: string[]): string {
  const prefix = `BK/${financialYear(bookingDate)}/`;
  const highest = existing
    .filter((ref) => ref.startsWith(prefix))
    .map((ref) => Number(ref.slice(prefix.length)))
    .reduce((max, n) => (Number.isFinite(n) && n > max ? n : max), 0);
  return `${prefix}${String(highest + 1).padStart(4, '0')}`;
}

/** Delivery checklist: what is done, and whether the vehicle can be handed over. */
export function deliveryReadiness(booking: Booking, vehicle: Vehicle | undefined, account: BookingAccount): DeliveryReadiness {
  const delivery = booking.delivery;
  const checks = {
    vehicleAllocated: Boolean(booking.vehicleId && vehicle),
    vehicleReceived: Boolean(vehicle?.receivedOn),
    fullyPaid: account.outstanding === 0,
    pdiDone: delivery?.pdiDone ?? false,
    documentsReady: delivery?.documentsReady ?? false,
    accessoriesFitted: booking.accessoriesCharges === 0 || (delivery?.accessoriesFitted ?? false),
  };
  const ready = Object.values(checks).every(Boolean);
  return { ...checks, ready, handoverStatus: handoverStatus(booking, checks.vehicleAllocated && checks.vehicleReceived, ready) };
}

function handoverStatus(booking: Booking, vehicleInYard: boolean, ready: boolean): HandoverStatus {
  if (booking.status === 'cancelled') return 'cancelled';
  if (booking.status === 'completed') return 'delivered';
  if (!vehicleInYard) return 'awaiting_vehicle';
  if (!ready) return 'preparing';
  return booking.delivery?.scheduledOn ? 'scheduled' : 'ready';
}

/** Days from the booking date allowed for each step (also the due dates of the dashboard tasks). */
export const BOOKING_STEP_DAYS = { allotVehicle: 7, issueInvoice: 14 } as const;

/** Where a booking is on the road to delivery, and how late its next step is. Cancelled bookings have left the road. */
export function bookingJourney(booking: Booking, invoicedOn: IsoDate | undefined, today: IsoDate): BookingJourney | undefined {
  if (booking.status === 'cancelled') return undefined;
  const at = (stage: BookingJourney['stage'], since: IsoDate, nextDueOn?: IsoDate): BookingJourney => ({
    stage,
    since,
    daysInStage: Math.max(daysBetween(since, today), 0),
    nextDueOn,
    daysLate: nextDueOn ? Math.max(daysBetween(nextDueOn, today), 0) : 0,
  });
  if (booking.status === 'completed') return at('delivered', booking.completedOn ?? booking.expectedDeliveryDate);
  if (!booking.vehicleId) return at('booked', booking.bookingDate, addDays(booking.bookingDate, BOOKING_STEP_DAYS.allotVehicle));
  const deliveryDue = booking.delivery?.scheduledOn ?? booking.expectedDeliveryDate;
  if (invoicedOn) return at('invoiced', invoicedOn, deliveryDue);
  const invoiceDue = addDays(booking.bookingDate, BOOKING_STEP_DAYS.issueInvoice);
  return at('allocated', booking.allocatedOn ?? booking.bookingDate, invoiceDue < deliveryDue ? invoiceDue : deliveryDue);
}

/** Readable list of the checks still missing, for error messages. */
export function missingChecks(readiness: DeliveryReadiness): string[] {
  const labels: [keyof DeliveryReadiness, string][] = [
    ['vehicleAllocated', 'allocate a vehicle'],
    ['vehicleReceived', 'the vehicle must arrive in the yard'],
    ['fullyPaid', 'collect the outstanding balance'],
    ['pdiDone', 'complete the pre-delivery inspection'],
    ['documentsReady', 'get the documents ready'],
    ['accessoriesFitted', 'fit the accessories'],
  ];
  return labels.filter(([key]) => !readiness[key]).map(([, label]) => label);
}

// ---------------------------------------------------------------- catalogue

export function sameVariant(a: { model: string; variant: string }, b: { model: string; variant: string }): boolean {
  return a.model === b.model && a.variant === b.variant;
}

/**
 * Only vehicles Inventory has received and passed at inspection, and not reserved or sold, can be allocated
 * (Inventory status in_stock). Vehicles in transit or awaiting inspection cannot.
 */
export function isAllocatable(vehicle: Pick<Vehicle, 'status'>): boolean {
  return vehicle.status === 'in_stock';
}

/**
 * Models and variants on sale: the active variants of the Inventory catalogue with their indicative price,
 * colours and stock. Availability for a new booking = in stock + in transit + awaiting inspection − confirmed
 * bookings for the variant still waiting for a vehicle (a booking may wait for a vehicle on its way; it is
 * allocated once Inventory has received and inspected one).
 */
export function catalogue(variants: VehicleVariant[], vehicles: Vehicle[], bookings: Booking[]): CatalogueItem[] {
  return variants
    .filter((variant) => variant.active)
    .map((variant) => {
      const own = vehicles.filter((v) => v.variantId === variant.id);
      const inStock = own.filter((v) => v.status === 'in_stock').length;
      const inTransit = own.filter((v) => v.status === 'in_transit').length;
      const awaitingInspection = own.filter((v) => v.status === 'received').length;
      const waitingBookings = bookings.filter((b) => b.status === 'confirmed' && !b.vehicleId && sameVariant(b, variant)).length;
      return {
        variantId: variant.id,
        manufacturer: variant.manufacturer,
        model: variant.model,
        variant: variant.variant,
        fuelType: variant.fuelType,
        transmission: variant.transmission,
        exShowroomPrice: variant.exShowroomPrice,
        colours: variant.colours,
        inStock,
        inTransit,
        awaitingInspection,
        waitingBookings,
        available: Math.max(inStock + inTransit + awaitingInspection - waitingBookings, 0),
      };
    })
    .sort((a, b) => a.model.localeCompare(b.model) || a.exShowroomPrice - b.exShowroomPrice);
}
