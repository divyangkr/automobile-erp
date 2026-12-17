'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import type { InvoiceableBooking } from '@erp/shared-types';
import { optional } from '@/components/crm/shared';
import { VehicleName } from '@/components/ui/Swatch';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Button } from '@/components/ui/Button';
import { SelectField, TextAreaField, TextField } from '@/components/ui/FormField';
import { Modal } from '@/components/ui/Modal';
import { createInvoice, listInvoiceableBookings } from '@/lib/api/finance';
import { useAuth } from '@/lib/auth/AuthProvider';
import { localToday } from '@/lib/dashboard/date-range';
import { rateLabel } from '@/lib/finance/labels';
import { useForm } from '@/lib/forms/useForm';
import { rules } from '@/lib/forms/validation';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { BookingLink, rupees } from './shared';
import records from '@/components/ui/Records.module.css';

/**
 * "New invoice" box, from an allocated or delivered booking. `bookingId` (or ?bookingId= on the
 * /finance/invoices/new page) preselects the booking. A booking can be invoiced only once a vehicle is allocated.
 * Without `onClose`, closing goes back to the invoices list.
 */
export function NewInvoice({
  bookingId: bookingIdProp,
  onClose,
  onSaved,
}: {
  bookingId?: string;
  onClose?: () => void;
  /** Stay where the box was opened (e.g. the lead page) instead of opening the new invoice. */
  onSaved?: () => void;
}) {
  const { can } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const canCreate = can('invoices:write');
  const bookings = useApiQuery(listInvoiceableBookings, [], { enabled: canCreate });
  const bookingId = bookingIdProp ?? params.get('bookingId') ?? '';
  const close = onClose ?? (() => router.push('/finance/invoices'));
  const unavailable =
    bookingId && bookings.state.status === 'success' && !bookings.state.data.some((b) => b.bookingId === bookingId);

  return (
    <Modal title="New invoice" description="From a booking's agreed price" size="lg" onClose={close}>
      {canCreate ? (
        <div className={records.form}>
          {unavailable && (
            <Alert tone="info">
              Booking {bookingId} cannot be invoiced: it has no vehicle yet, or is already invoiced or cancelled.
            </Alert>
          )}
          <AsyncContent
            state={bookings.state}
            onRetry={bookings.reload}
            loadingLabel="Loading bookings…"
            isEmpty={(rows) => rows.length === 0}
            empty={
              <EmptyState art="done" title="No bookings to invoice">
                A booking can be invoiced once a vehicle is allocated.
              </EmptyState>
            }
          >
            {(rows) => <InvoiceForm bookings={rows} bookingId={bookingId} onCancel={close} onSaved={onSaved} />}
          </AsyncContent>
        </div>
      ) : (
        <Alert tone="error" title="Not allowed">
          Your role cannot create invoices.
        </Alert>
      )}
    </Modal>
  );
}

function InvoiceForm({ bookings, bookingId, onCancel, onSaved }: { bookings: InvoiceableBooking[]; bookingId: string; onCancel: () => void; onSaved?: () => void }) {
  const router = useRouter();
  const [initialValues] = useState(() => ({
    bookingId: bookings.some((b) => b.bookingId === bookingId) ? bookingId : '',
    invoiceDate: localToday(),
    notes: '',
  }));
  const form = useForm({
    initialValues,
    rules: { bookingId: [rules.required('Booking')], invoiceDate: [rules.required('Invoice date')] },
    onSubmit: async (values) => {
      const invoice = await createInvoice({ bookingId: values.bookingId, invoiceDate: values.invoiceDate, notes: optional(values.notes) });
      if (onSaved) onSaved();
      else router.push(`/finance/invoices/${encodeURIComponent(invoice.id)}?created=1`);
    },
  });
  const selected = bookings.find((b) => b.bookingId === form.values.bookingId);

  return (
    <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      <div className={records.formGrid}>
        <SelectField
          label="Booking"
          required
          placeholder="Choose a booking"
          options={bookings.map((b) => ({ value: b.bookingId, label: `${b.reference} · ${b.customerName} · ${b.vehicleLabel}` }))}
          {...form.field('bookingId')}
        />
        <TextField label="Invoice date" type="date" required max={localToday()} {...form.field('invoiceDate')} />
      </div>
      {selected && (
        <dl className={records.details}>
          <div>
            <dt>Booking</dt>
            <dd>
              <BookingLink id={selected.bookingId} reference={selected.reference} /> · {selected.status === 'completed' ? 'Delivered' : 'Allocated'}
            </dd>
          </div>
          <div>
            <dt>Customer</dt>
            <dd>{selected.customerName}</dd>
          </div>
          <div>
            <dt>Vehicle</dt>
            <dd>
              <VehicleName label={selected.vehicleLabel} />
            </dd>
          </div>
          <div>
            <dt>Invoice total</dt>
            <dd>{rupees(selected.totalAmount)}</dd>
          </div>
          <div>
            <dt>Tax rate</dt>
            <dd>{rateLabel(selected.rate)}{selected.rate.rateId ? '' : ' (default)'}</dd>
          </div>
          <div>
            <dt>Received so far</dt>
            <dd>
              {rupees(selected.received)} · outstanding {rupees(Math.max(selected.totalAmount - selected.received, 0))}
            </dd>
          </div>
        </dl>
      )}
      <TextAreaField label="Notes" maxLength={1000} {...form.field('notes')} />
      <div className={records.formActions}>
        <Button variant="secondary" onClick={onCancel} disabled={form.submitting}>
          Cancel
        </Button>
        <Button type="submit" loading={form.submitting}>
          Create invoice
        </Button>
      </div>
    </form>
  );
}
