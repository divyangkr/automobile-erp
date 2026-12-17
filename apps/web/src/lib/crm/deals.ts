import type { Booking, BookingView, Lead, LeadStatus } from '@erp/shared-types';

/**
 * A deal is one sale from enquiry to handover: the lead, then its quotations and booking (Sales), invoice (Finance) and
 * delivery. The lead page shows it as one record; the pipeline board shows every deal by stage.
 */
export const DEAL_STAGES = ['New', 'Contacted', 'Interested', 'Quotation', 'Booked', 'Allocated', 'Invoiced', 'Delivered'] as const;
export type DealStage = (typeof DEAL_STAGES)[number];

const LEAD_STAGE: Record<Exclude<LeadStatus, 'lost'>, number> = { new: 0, contacted: 1, interested: 2, converted: 2 };

/**
 * The lead a booking came from (the same rule as the API's leadOfBooking): a confirmed lead of the same customer,
 * enquired on or before the booking and for the same model (or none noted). One confirmed on the booking day wins.
 */
export function leadOfBooking<L extends Lead>(leads: L[], booking: Pick<Booking, 'customerId' | 'model' | 'bookingDate'>): L | undefined {
  const model = booking.model.toLowerCase();
  return leads
    .filter(
      (lead) =>
        lead.status === 'converted' &&
        lead.customerId === booking.customerId &&
        lead.enquiryDate <= booking.bookingDate &&
        (!lead.modelOfInterest?.trim() || lead.modelOfInterest.trim().toLowerCase().startsWith(model)),
    )
    .sort(
      (a, b) =>
        Number(b.convertedOn === booking.bookingDate) - Number(a.convertedOn === booking.bookingDate) || b.enquiryDate.localeCompare(a.enquiryDate),
    )[0];
}

/** The booking of a lead's deal: the latest one that maps back to this lead, preferring one not cancelled. */
export function bookingOfLead<B extends Booking>(lead: Lead, leads: Lead[], bookings: B[]): B | undefined {
  const mine = bookings.filter((b) => leadOfBooking(leads, b)?.id === lead.id);
  const order = (b: B) => (b.status === 'cancelled' ? 1 : 0);
  return mine.sort((a, b) => order(a) - order(b) || b.bookingDate.localeCompare(a.bookingDate))[0];
}

const BOOKING_STAGE = { booked: 4, allocated: 5, invoiced: 6, delivered: 7 } as const;

/**
 * Index into DEAL_STAGES: the booking's journey once booked; before that the lead's status, moved on to Quotation when
 * `quoted` (a quotation sent or accepted to the customer since the enquiry).
 */
export function dealStageIndex(lead: Pick<Lead, 'status'> | undefined, booking: BookingView | undefined, quoted = false): number {
  if (booking && booking.status !== 'cancelled') {
    if (booking.status === 'completed') return 7;
    return (booking.journey && BOOKING_STAGE[booking.journey.stage]) ?? (booking.vehicleId ? 5 : 4);
  }
  const stage = (lead && lead.status !== 'lost' && LEAD_STAGE[lead.status]) || 0;
  return quoted && stage >= 2 ? 3 : stage;
}
