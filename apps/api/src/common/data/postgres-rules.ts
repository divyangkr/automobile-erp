/**
 * Rules PostgreSQL enforces itself, as unique indexes on the stored records. The services check the same rules first
 * and give a friendlier message; these stop two requests that arrive together from both getting through, and any
 * future code path that forgets a check. A broken rule becomes 409 on the field named here.
 */
export interface UniqueRule {
  /** Index name, unique across the database. */
  name: string;
  /** The value that must be unique, as SQL on the record (`data`). */
  value: string;
  /** Only records that match (SQL), e.g. active ones. */
  where?: string;
  field: string;
  message: string;
}

const text = (field: string) => `(data->>'${field}')`;

export const UNIQUE_RULES: Record<string, UniqueRule[]> = {
  bookings: [
    { name: 'bookings_reference_unique', value: text('reference'), field: 'reference', message: 'Another booking has this reference' },
    {
      name: 'bookings_one_active_per_vehicle',
      value: text('vehicleId'),
      where: `data->>'vehicleId' IS NOT NULL AND data->>'status' IN ('confirmed', 'allocated')`,
      field: 'vehicleId',
      message: 'This car is already allotted to another booking',
    },
  ],
  invoices: [
    { name: 'invoices_number_unique', value: text('invoiceNumber'), field: 'invoiceNumber', message: 'Another invoice has this number' },
    { name: 'invoices_one_active_per_booking', value: text('bookingId'), where: `data->>'status' = 'active'`, field: 'bookingId', message: 'This booking already has an active invoice' },
  ],
  registrations: [
    { name: 'registrations_one_per_booking', value: text('bookingId'), field: 'bookingId', message: 'This booking already has a registration' },
    { name: 'registrations_application_unique', value: text('applicationNumber'), where: `data->>'applicationNumber' IS NOT NULL`, field: 'applicationNumber', message: 'Another registration has this application number' },
    { name: 'registrations_number_unique', value: text('registrationNumber'), where: `data->>'registrationNumber' IS NOT NULL`, field: 'registrationNumber', message: 'Another vehicle has this registration number' },
  ],
  vehicles: [
    { name: 'vehicles_vin_unique', value: `upper(data->>'vin')`, field: 'vin', message: 'Another vehicle has this VIN' },
    { name: 'vehicles_engine_unique', value: `upper(data->>'engineNumber')`, field: 'engineNumber', message: 'Another vehicle has this engine number' },
  ],
  customers: [{ name: 'customers_phone_unique', value: text('phone'), field: 'phone', message: 'Another customer has this phone number' }],
  users: [{ name: 'users_email_unique', value: `lower(data->>'email')`, field: 'email', message: 'Another user has this email' }],
  'purchase-orders': [{ name: 'purchase_orders_reference_unique', value: text('reference'), field: 'reference', message: 'Another order has this reference' }],
};

export function ruleNamed(name: string | undefined): UniqueRule | undefined {
  return Object.values(UNIQUE_RULES)
    .flat()
    .find((r) => r.name === name);
}
