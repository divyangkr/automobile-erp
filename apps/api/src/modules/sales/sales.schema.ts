import type {
  AdjustmentRequest,
  AllocateVehicleRequest,
  BookingStatus,
  CancelBookingRequest,
  CompleteDeliveryRequest,
  CustomerDocumentRequest,
  ConvertQuotationRequest,
  CreateQuotationRequest,
  HandoverStatus,
  PaymentMode,
  PriceBreakdown,
  QuotationStatus,
  QuotationStatusRequest,
  RecordPaymentRequest,
  UpdateBookingRequest,
  UpdateDeliveryRequest,
} from '@erp/shared-types';
import type { Schema } from '../../common/validation/schema';

/** Request schemas for /api/sales. Cross-field and status rules are checked in the services. */

export const PAYMENT_MODES: readonly PaymentMode[] = ['cash', 'upi', 'bank_transfer', 'cheque', 'card', 'loan'];
export const QUOTATION_STATUSES: readonly QuotationStatus[] = ['draft', 'sent', 'accepted', 'rejected', 'expired'];
export const BOOKING_STATUSES: readonly BookingStatus[] = ['confirmed', 'allocated', 'cancelled', 'completed'];

const MAX_AMOUNT = 10_00_00_000;
const charge = (label: string) => ({ type: 'number', integer: true, min: 0, max: MAX_AMOUNT, label }) as const;

const priceSchema: Schema<PriceBreakdown> = {
  exShowroomPrice: { type: 'number', integer: true, min: 1, max: MAX_AMOUNT, label: 'Ex-showroom price' },
  registrationCharges: charge('Registration charges'),
  insuranceCharges: charge('Insurance'),
  accessoriesCharges: charge('Accessories'),
  extendedWarrantyCharges: charge('Extended warranty'),
  otherCharges: charge('Other charges'),
  discount: charge('Discount'),
};

/** Fields of a quotation that can be set on create and edited later. */
export const quotationSchema: Schema<Omit<CreateQuotationRequest, 'status'>> = {
  ...priceSchema,
  customerId: { type: 'string', label: 'Customer', optional: true },
  leadId: { type: 'string', label: 'Lead', optional: true },
  salesExecutiveId: { type: 'string', label: 'Sales executive', optional: true },
  model: { type: 'string', maxLength: 60 },
  variant: { type: 'string', maxLength: 60 },
  colour: { type: 'string', maxLength: 40, optional: true },
  quotationDate: { type: 'string', format: 'date', label: 'Quotation date' },
  validUntil: { type: 'string', format: 'date', label: 'Valid until' },
  notes: { type: 'string', maxLength: 1000, optional: true },
};

export const createQuotationSchema: Schema<CreateQuotationRequest> = {
  ...quotationSchema,
  status: { type: 'enum', values: ['draft', 'sent'], optional: true },
};

export const quotationStatusSchema: Schema<QuotationStatusRequest> = {
  status: { type: 'enum', values: ['sent', 'accepted', 'rejected', 'expired'] },
};

export const convertQuotationSchema: Schema<ConvertQuotationRequest> = {
  bookingDate: { type: 'string', format: 'date', label: 'Booking date', optional: true },
  bookingAmount: { type: 'number', integer: true, min: 1, max: MAX_AMOUNT, label: 'Booking advance' },
  paymentMode: { type: 'enum', values: PAYMENT_MODES, label: 'Payment mode' },
  paymentReference: { type: 'string', maxLength: 100, label: 'Payment reference', optional: true },
  colour: { type: 'string', maxLength: 40, optional: true },
  expectedDeliveryDate: { type: 'string', format: 'date', label: 'Expected delivery date' },
  salesExecutiveId: { type: 'string', label: 'Sales executive', optional: true },
};

export interface QuotationQuery {
  search?: string;
  status?: QuotationStatus;
  customerId?: string;
  leadId?: string;
}

export const quotationQuerySchema: Schema<QuotationQuery> = {
  search: { type: 'string', maxLength: 100, optional: true },
  status: { type: 'enum', values: QUOTATION_STATUSES, optional: true },
  customerId: { type: 'string', optional: true },
  leadId: { type: 'string', optional: true },
};

export interface BookingQuery {
  search?: string;
  status?: BookingStatus;
  customerId?: string;
  handoverStatus?: HandoverStatus;
}

export const bookingQuerySchema: Schema<BookingQuery> = {
  search: { type: 'string', maxLength: 100, optional: true },
  status: { type: 'enum', values: BOOKING_STATUSES, optional: true },
  customerId: { type: 'string', optional: true },
  handoverStatus: {
    type: 'enum',
    values: ['awaiting_vehicle', 'preparing', 'ready', 'scheduled', 'delivered', 'cancelled'],
    label: 'Handover status',
    optional: true,
  },
};

export const updateBookingSchema: Schema<UpdateBookingRequest> = {
  expectedDeliveryDate: { type: 'string', format: 'date', label: 'Expected delivery date', optional: true },
  salesExecutiveId: { type: 'string', label: 'Sales executive', optional: true },
  notes: { type: 'string', maxLength: 1000, optional: true },
};

export const customerDocumentSchema: Schema<CustomerDocumentRequest> = {
  done: { type: 'boolean' },
};

export const cancelBookingSchema: Schema<CancelBookingRequest> = {
  reason: { type: 'string', minLength: 3, maxLength: 300 },
};

export const allocateVehicleSchema: Schema<AllocateVehicleRequest> = {
  vehicleId: { type: 'string', label: 'Vehicle' },
};

export const recordPaymentSchema: Schema<RecordPaymentRequest> = {
  amount: { type: 'number', integer: true, min: 1, max: MAX_AMOUNT },
  mode: { type: 'enum', values: PAYMENT_MODES, label: 'Payment mode' },
  receivedOn: { type: 'string', format: 'date', label: 'Received date' },
  reference: { type: 'string', maxLength: 100, optional: true },
};

export const adjustmentSchema: Schema<AdjustmentRequest> = {
  amount: { type: 'number', integer: true, min: -MAX_AMOUNT, max: MAX_AMOUNT },
  reason: { type: 'string', minLength: 3, maxLength: 300 },
};

export const updateDeliverySchema: Schema<UpdateDeliveryRequest> = {
  scheduledOn: { type: 'string', format: 'date', label: 'Delivery date', optional: true },
  pdiDone: { type: 'boolean', label: 'Pre-delivery inspection', optional: true },
  documentsReady: { type: 'boolean', label: 'Documents ready', optional: true },
  accessoriesFitted: { type: 'boolean', label: 'Accessories fitted', optional: true },
  notes: { type: 'string', maxLength: 1000, optional: true },
};

export const completeDeliverySchema: Schema<CompleteDeliveryRequest> = {
  deliveredOn: { type: 'string', format: 'date', label: 'Delivery date' },
  handedOverById: { type: 'string', label: 'Handed over by', optional: true },
  notes: { type: 'string', maxLength: 1000, optional: true },
};
