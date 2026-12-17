import type { Payment, PaymentMode } from './finance';
import type { FuelType, Transmission, Vehicle } from './inventory';
import type { BaseRecord, IsoDate } from './records';
import type { RegistrationDocument } from './registrations';

/**
 * Sales models: quotations, bookings, payments against bookings, and delivery.
 * Business rules are documented in docs/architecture.md, "Sales".
 * All amounts are whole rupees.
 */

/**
 * The price of a vehicle as quoted to a customer (Indian "on-road price").
 * The ex-showroom price already includes GST, as Indian price lists do.
 * Total = ex-showroom + registration + insurance + accessories + extended warranty + other − discount.
 */
export interface PriceBreakdown {
  exShowroomPrice: number;
  /** Road tax and registration, collected for the RTO. */
  registrationCharges: number;
  /** First-year insurance premium, collected for the insurer. */
  insuranceCharges: number;
  accessoriesCharges: number;
  extendedWarrantyCharges: number;
  /** FASTag, number plates and similar. */
  otherCharges: number;
  discount: number;
}

// ---------------------------------------------------------------- quotations

/** draft → sent → accepted or rejected. Draft and sent quotations past their validity read as expired. */
export type QuotationStatus = 'draft' | 'sent' | 'accepted' | 'rejected' | 'expired';

export interface Quotation extends BaseRecord, PriceBreakdown {
  /** The customer quoted. A quotation for a lead not yet a customer has only `leadId`; booking it makes the customer. */
  customerId?: string;
  /** The enquiry the quotation was made for, when made from a lead. */
  leadId?: string;
  salesExecutiveId?: string;
  model: string;
  variant: string;
  /** The colour asked for, if decided. A booking needs one. */
  colour?: string;
  fuelType?: FuelType;
  /** Worked out by the API from the price breakdown. */
  totalAmount: number;
  quotationDate: IsoDate;
  validUntil: IsoDate;
  /** Stored status. Responses show "expired" for a draft or sent quotation past `validUntil`. */
  status: QuotationStatus;
  /** Set when the quotation is converted into a booking. */
  bookingId?: string;
  notes?: string;
}

export interface QuotationView extends Quotation {
  customerName: string;
  customerPhone?: string;
}

/** POST /api/sales/quotations. A new quotation is a draft unless sent straight away. */
export interface CreateQuotationRequest extends PriceBreakdown {
  /** A customer, or a lead (`leadId`), or both. */
  customerId?: string;
  leadId?: string;
  salesExecutiveId?: string;
  model: string;
  variant: string;
  colour?: string;
  quotationDate: IsoDate;
  validUntil: IsoDate;
  status?: 'draft' | 'sent';
  notes?: string;
}

/** PATCH /api/sales/quotations/:id. Only draft and sent quotations can be edited. */
export type UpdateQuotationRequest = {
  [K in Exclude<keyof CreateQuotationRequest, 'status'>]?: CreateQuotationRequest[K] | null;
};

/** POST /api/sales/quotations/:id/status */
export interface QuotationStatusRequest {
  status: 'sent' | 'accepted' | 'rejected' | 'expired';
}

/** POST /api/sales/quotations/:id/convert: turns an accepted quotation into a booking and records the booking amount. */
export interface ConvertQuotationRequest {
  /** Defaults to today. */
  bookingDate?: IsoDate;
  /** The amount collected at booking, recorded as a separate "booking amount" payment. */
  bookingAmount: number;
  paymentMode: PaymentMode;
  paymentReference?: string;
  /** Required when the quotation has no colour. */
  colour?: string;
  expectedDeliveryDate: IsoDate;
  salesExecutiveId?: string;
}

// ---------------------------------------------------------------- bookings

/** confirmed → allocated (a vehicle is reserved) → completed (delivered), or cancelled before delivery. */
export type BookingStatus = 'confirmed' | 'allocated' | 'cancelled' | 'completed';

/** A change to the amount payable, recorded by an authorised user (Administrator). */
export interface BookingAdjustment {
  /** Positive adds to the payable amount (e.g. extra accessories); negative reduces it. */
  amount: number;
  reason: string;
  recordedOn: IsoDate;
  /** Name of the user who recorded it. */
  recordedBy: string;
}

/** Delivery checklist and handover. */
export interface BookingDelivery {
  scheduledOn?: IsoDate;
  /** Pre-delivery inspection done. */
  pdiDone: boolean;
  /** Invoice, insurance and registration papers ready. */
  documentsReady: boolean;
  /** Only needed when accessories were sold. */
  accessoriesFitted: boolean;
  deliveredOn?: IsoDate;
  /** Employee who handed over the vehicle. */
  handedOverById?: string;
  notes?: string;
}

/** The customer's own papers for registration, which Sales can collect from the day of booking. */
export type CustomerDocument = Extract<RegistrationDocument, 'identity_proof' | 'address_proof' | 'pan_or_form_60'>;

export interface CollectedDocument {
  key: CustomerDocument;
  doneOn: IsoDate;
}

/** PATCH /api/sales/bookings/:id/documents/:key */
export interface CustomerDocumentRequest {
  done: boolean;
}

export interface Booking extends BaseRecord, PriceBreakdown {
  /** Human-readable, unique: "BK/26-27/0021" (Indian financial year, running number). */
  reference: string;
  /** The accepted quotation the booking came from. */
  quotationId?: string;
  customerId: string;
  salesExecutiveId?: string;
  /** The vehicle requirement. */
  model: string;
  variant: string;
  colour: string;
  fuelType?: FuelType;
  /** Price agreed in the quotation (the breakdown is copied from it). */
  totalAmount: number;
  bookingDate: IsoDate;
  /** The amount collected at booking. It is also a separate payment record. */
  bookingAmount: number;
  expectedDeliveryDate: IsoDate;
  status: BookingStatus;
  /** The vehicle reserved for this booking. */
  vehicleId?: string;
  allocatedOn?: IsoDate;
  adjustments?: BookingAdjustment[];
  delivery?: BookingDelivery;
  /** Collected before registration starts, then copied to its checklist (ticked there from then on). */
  customerDocuments?: CollectedDocument[];
  /** Delivery date; the sale is complete from this day. */
  completedOn?: IsoDate;
  cancelledOn?: IsoDate;
  cancellationReason?: string;
  notes?: string;
}

/** Money on a booking. */
export interface BookingAccount {
  /** Total amount plus adjustments. */
  payable: number;
  /** Sum of payments recorded against the booking. */
  received: number;
  /** payable − received (never negative). */
  outstanding: number;
}

/** Where the handover stands. */
export type HandoverStatus = 'awaiting_vehicle' | 'preparing' | 'ready' | 'scheduled' | 'delivered' | 'cancelled';

export interface DeliveryReadiness {
  vehicleAllocated: boolean;
  /** The allocated vehicle has arrived in the yard (not in transit). */
  vehicleReceived: boolean;
  fullyPaid: boolean;
  pdiDone: boolean;
  documentsReady: boolean;
  /** True when no accessories were sold. */
  accessoriesFitted: boolean;
  /** Every check passed: the vehicle can be handed over. */
  ready: boolean;
  handoverStatus: HandoverStatus;
}

/** The road to delivery: where a booking is now. */
export type JourneyStage = 'booked' | 'allocated' | 'invoiced' | 'delivered';

/** Progress of a booking that is not cancelled, worked out against today (India time). */
export interface BookingJourney {
  stage: JourneyStage;
  /** Day the booking reached this stage. */
  since: IsoDate;
  daysInStage: number;
  /** Day the next step should be done by (the same dates as the dashboard tasks). Not set once delivered. */
  nextDueOn?: IsoDate;
  /** Days past nextDueOn; 0 when on time. Above 0 the booking is stuck. */
  daysLate: number;
}

/** A booking as listed by GET /api/sales/bookings. */
export interface BookingView extends Booking, BookingAccount {
  customerName: string;
  customerPhone?: string;
  /** e.g. "Sedan VX · Midnight Black · MA1SD45VXRK000001" once allocated. */
  vehicleLabel?: string;
  handoverStatus: HandoverStatus;
  /** Date of the active invoice, once raised (Finance). */
  invoicedOn?: IsoDate;
  /** Not set for cancelled bookings. */
  journey?: BookingJourney;
}

/** GET /api/sales/bookings/:id */
export interface BookingDetail extends BookingView {
  payments: Payment[];
  /** The active invoice (Finance), once raised. */
  invoice?: { id: string; invoiceNumber: string };
  vehicle?: Vehicle;
  readiness: DeliveryReadiness;
}

/** PATCH /api/sales/bookings/:id (active bookings only). */
export interface UpdateBookingRequest {
  expectedDeliveryDate?: IsoDate;
  salesExecutiveId?: string | null;
  notes?: string | null;
}

export interface CancelBookingRequest {
  reason: string;
}

export interface AllocateVehicleRequest {
  vehicleId: string;
}

/** POST /api/sales/bookings/:id/payments: a payment after the booking amount. */
export interface RecordPaymentRequest {
  amount: number;
  mode: PaymentMode;
  receivedOn: IsoDate;
  reference?: string;
}

/** POST /api/sales/bookings/:id/adjustments (Administrator). */
export interface AdjustmentRequest {
  amount: number;
  reason: string;
}

/** PATCH /api/sales/bookings/:id/delivery: the readiness checklist. */
export interface UpdateDeliveryRequest {
  scheduledOn?: IsoDate | null;
  pdiDone?: boolean;
  documentsReady?: boolean;
  accessoriesFitted?: boolean;
  notes?: string | null;
}

/** POST /api/sales/bookings/:id/deliver: hands over the vehicle and completes the sale. */
export interface CompleteDeliveryRequest {
  deliveredOn: IsoDate;
  handedOverById?: string;
  notes?: string;
}

// ---------------------------------------------------------------- catalogue and overview

/** A model and variant the dealership sells, from the vehicles in Inventory (GET /api/sales/catalogue). */
export interface CatalogueItem {
  /** The Inventory catalogue variant. */
  variantId: string;
  manufacturer: string;
  model: string;
  variant: string;
  fuelType: FuelType;
  transmission: Transmission;
  /** Indicative ex-showroom price from the Inventory catalogue. */
  exShowroomPrice: number;
  colours: string[];
  /** Received, inspected and not reserved: can be allocated now. */
  inStock: number;
  inTransit: number;
  /** Arrived, not yet through inspection (or failed it). */
  awaitingInspection: number;
  /** Active bookings for this variant still waiting for a vehicle. */
  waitingBookings: number;
  /** In stock + awaiting inspection + in transit − waiting bookings. A new booking needs at least 1. */
  available: number;
}

/** GET /api/sales/summary */
export interface SalesOverview {
  today: IsoDate;
  quotations: {
    /** Draft or sent, still valid. */
    open: number;
    openValue: number;
    /** Accepted but not yet booked. */
    acceptedNotBooked: number;
  };
  bookings: {
    /** Confirmed or allocated. */
    active: number;
    awaitingAllocation: number;
    readyForDelivery: number;
  };
  /** Outstanding balance across active bookings. */
  outstandingBalance: number;
  /** Deliveries this calendar month (India time). */
  completedThisMonth: number;
  /** Revenue excluding GST of those deliveries. */
  revenueThisMonth: number;
}
