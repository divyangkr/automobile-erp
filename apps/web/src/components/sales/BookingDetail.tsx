'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { BookingDetail as Detail, Permission, SalesExecutive } from '@erp/shared-types';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent } from '@/components/ui/AsyncStates';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SelectField, TextAreaField, TextField } from '@/components/ui/FormField';
import { executiveName, executiveOptions, nullable, useSalesExecutives } from '@/components/crm/shared';
import { errorMessage } from '@/lib/api/client';
import { cancelBooking, deleteBooking, getBooking, updateBooking } from '@/lib/api/sales';
import { useAuth } from '@/lib/auth/AuthProvider';
import { formatDate, formatShortDate, plural } from '@/lib/format';
import { useForm } from '@/lib/forms/useForm';
import { rules } from '@/lib/forms/validation';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { FUEL_TYPE } from '@/lib/inventory/labels';
import { AccountCard, AllocateVehicleDialog, DeliveryCard, canAllocateVehicle, type BookingPanel, type Notice } from './BookingPanels';
import { BookingJourneyCard, HandoverBadge, rupees } from './shared';
import records from '@/components/ui/Records.module.css';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { NextStep } from '@/components/ui/NextStep';
import { RowMenu } from '@/components/ui/RowMenu';
import { ColourName } from '@/components/ui/Swatch';

export interface BookingStep {
  title: string;
  detail?: string;
  late?: string;
  button?: string;
  panel?: BookingPanel;
  href?: string;
}

/**
 * What the booking waits for, in the order the work is done: vehicle, invoice, payment, preparation, handover. Picks the
 * first that this role can do; when there is none, the first one, without a button.
 */
export function bookingNextStep(b: Detail, can: (permission: Permission) => boolean): BookingStep | undefined {
  if (b.status === 'cancelled') return undefined;
  const late = b.journey && b.journey.daysLate > 0 ? `${plural(b.journey.daysLate, 'day')} late` : undefined;
  const write = can('bookings:write');
  const steps: (BookingStep & { allowed: boolean })[] = [];
  if (b.status === 'confirmed') {
    steps.push({ title: 'Allocate a vehicle', detail: `${b.model} ${b.variant} in ${b.colour}`, button: 'Allocate vehicle', panel: 'allocate', late, allowed: can('vehicles:write') && can('vehicles:read') });
  }
  if (b.status !== 'confirmed' && !b.invoice) {
    steps.push({ title: 'Issue the invoice', detail: rupees(b.payable), button: 'Create invoice', href: `/finance/invoices/new?bookingId=${b.id}`, late, allowed: can('invoices:write') });
  }
  if (b.status === 'allocated') {
    const after = b.journey?.stage === 'invoiced' ? late : undefined;
    if (b.outstanding > 0) {
      steps.push({ title: `Collect ${rupees(b.outstanding)}`, detail: 'Needed before handover', button: 'Record payment', panel: 'payment', late: after, allowed: can('payments:write') });
    }
    const prepared = b.delivery?.pdiDone && b.delivery.documentsReady && (b.accessoriesCharges === 0 || b.delivery.accessoriesFitted);
    if (!prepared) steps.push({ title: 'Prepare the handover', detail: 'Inspection, documents and accessories', button: 'Prepare handover', panel: 'prepare', late: after, allowed: write });
    if (b.readiness.ready) {
      steps.push({
        title: 'Hand over the car',
        detail: b.delivery?.scheduledOn ? `Agreed for ${formatShortDate(b.delivery.scheduledOn)}` : 'Every check is done',
        button: 'Hand over',
        panel: 'deliver',
        late: after,
        allowed: write,
      });
    }
  }
  // Once Inventory has allocated the car, the steps after it say so.
  if (b.status === 'allocated' && b.allocatedOn) {
    for (const step of steps) step.detail = `Car allocated ${formatShortDate(b.allocatedOn)} · ${step.detail}`;
  }
  const mine = steps.find((s) => s.allowed);
  if (mine) return mine;
  if (!steps[0]) return undefined;
  if (b.status === 'confirmed') {
    return { title: 'Allocation pending', detail: `${b.model} ${b.variant} in ${b.colour} · waiting for Inventory`, late: steps[0].late };
  }
  return { title: steps[0].title, detail: `${steps[0].detail} · done by another team`, late: steps[0].late };
}

/** One booking: details, account and payments, vehicle allocation, delivery, and cancellation. */
export function BookingDetail({ id, created = false }: { id: string; created?: boolean }) {
  const confirm = useConfirm();
  const { can } = useAuth();
  const router = useRouter();
  const executives = useSalesExecutives();
  const { state, reload } = useApiQuery((signal) => getBooking(id, signal), [id], { keepData: true });
  const [notice, setNotice] = useState<Notice | undefined>(
    created ? { tone: 'success', text: 'Booking created and the booking advance recorded as its first payment.' } : undefined,
  );
  const [mode, setMode] = useState<'view' | 'edit' | 'cancel'>('view');
  const [panel, setPanel] = useState<BookingPanel>();
  const [busy, setBusy] = useState(false);
  const canWrite = can('bookings:write');

  /** After any change: show the message and reload the booking. */
  const done = (next: Notice) => {
    setNotice(next);
    setMode('view');
    reload();
  };

  const remove = async (b: Detail) => {
    if (!(await confirm({ title: `Delete booking ${b.reference}?`, message: 'This cancelled booking is removed. This cannot be undone.', confirmLabel: 'Delete booking', tone: 'danger' }))) return;
    setBusy(true);
    try {
      await deleteBooking(b.id);
      router.push('/sales/bookings');
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error) });
      setBusy(false);
    }
  };

  const notFound = state.status === 'error' && /not found/i.test(state.message);

  return (
    <>
      <Link href="/sales/bookings" className={records.back}>
        ← All bookings
      </Link>
      {notFound ? (
        <Alert tone="error" title="Booking not found">
          There is no booking with ID {id}. It may have been deleted.
        </Alert>
      ) : (
        <AsyncContent state={state} onRetry={reload} loadingLabel="Loading booking…">
          {(b) => {
            const active = b.status === 'confirmed' || b.status === 'allocated';
            const next = bookingNextStep(b, can);
            const panelProps = { booking: b, onDone: done, open: panel, setOpen: setPanel, next: next?.panel };
            return (
              <div className={records.stack}>
                <div className={records.titleRow}>
                  <h1 className={records.heading}>Booking {b.reference}</h1>
                  <HandoverBadge status={b.status === 'cancelled' ? 'cancelled' : b.status === 'completed' ? 'delivered' : b.handoverStatus} />
                  <span className={records.muted}>
                    {b.model} {b.variant} for {b.customerName}
                  </span>
                  <div className={records.titleActions}>
                    {b.invoice && (
                      <ButtonLink size="sm" variant="secondary" href={`/finance/invoices/${encodeURIComponent(b.invoice.id)}`}>
                        Invoice {b.invoice.invoiceNumber}
                      </ButtonLink>
                    )}
                    {canWrite && active && (
                      <Button size="sm" variant="secondary" onClick={() => setMode('edit')} disabled={busy}>
                        Edit
                      </Button>
                    )}
                    <RowMenu
                      label={`More actions for booking ${b.reference}`}
                      disabled={busy}
                      items={[
                        canAllocateVehicle(b, can) && Boolean(b.vehicleId) && { label: 'Change vehicle', onSelect: () => setPanel('allocate') },
                        canWrite && active && !b.invoice && { label: 'Cancel booking', onSelect: () => setMode('cancel'), danger: true },
                        can('bookings:delete') && b.status === 'cancelled' && b.payments.length === 0 && { label: 'Delete', onSelect: () => void remove(b), danger: true },
                      ]}
                    />
                  </div>
                </div>

                {next && (
                  <NextStep title={next.title} detail={next.detail} late={next.late}>
                    {next.href ? <ButtonLink href={next.href}>{next.button}</ButtonLink> : next.panel ? <Button onClick={() => setPanel(next.panel)}>{next.button}</Button> : undefined}
                  </NextStep>
                )}

                {b.journey && <BookingJourneyCard booking={b} />}

                {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
                {b.status === 'completed' && b.completedOn && (
                  <Alert tone="success" title="Sale completed">
                    Delivered on {formatDate(b.completedOn)}
                    {b.delivery?.handedOverById ? ` by ${executiveName(executives, b.delivery.handedOverById)}` : ''}. It counts in the
                    sales figures from that date.
                  </Alert>
                )}
                {b.status === 'cancelled' && (
                  <Alert tone="info" title="Booking cancelled">
                    Cancelled{b.cancelledOn ? ` on ${formatDate(b.cancelledOn)}` : ''}: {b.cancellationReason ?? 'no reason recorded'}. A cancelled
                    booking is not a sale; any vehicle it held was released.
                    {b.received > 0 ? ` ${rupees(b.received)} was received and stays on record for the accounts team.` : ''}
                  </Alert>
                )}

                <Card title="Booking details">
                  {mode === 'edit' && (
                    <Modal title={`Edit booking ${b.reference}`} onClose={() => setMode('view')}>
                      <EditBookingForm
                        booking={b}
                        executives={executives}
                        onCancel={() => setMode('view')}
                        onSaved={() => done({ tone: 'success', text: 'Booking saved.' })}
                      />
                    </Modal>
                  )}
                  {mode === 'cancel' && (
                    <Modal title={`Cancel booking ${b.reference}`} onClose={() => setMode('view')}>
                      <CancelBookingForm
                        booking={b}
                        onCancel={() => setMode('view')}
                        onCancelled={() =>
                          done({ tone: 'info', text: `Booking ${b.reference} cancelled.${b.vehicleId ? ` ${b.vehicleId} is free for other bookings.` : ''}` })
                        }
                      />
                    </Modal>
                  )}
                  <BookingDetails
                    booking={b}
                    executiveLabel={executiveName(executives, b.salesExecutiveId)}
                    canAllocate={canAllocateVehicle(b, can) && next?.panel !== 'allocate'}
                    onAllocate={() => setPanel('allocate')}
                  />
                </Card>
                <AllocateVehicleDialog booking={b} onDone={done} open={panel} setOpen={setPanel} />

                <div className={records.columns}>
                  <AccountCard {...panelProps} />
                  <DeliveryCard {...panelProps} executives={executives} />
                </div>
              </div>
            );
          }}
        </AsyncContent>
      )}
    </>
  );
}

/** Whether a vehicle is allocated, which one, and its place in stock. */
function allocationText(b: Detail): string {
  if (b.status === 'cancelled') return 'Released: the booking was cancelled';
  const v = b.vehicle;
  if (!v) return 'Waiting for a vehicle';
  const where = v.status === 'sold' ? 'delivered' : v.receivedOn ? 'in the yard' : 'on its way';
  return `${v.id} allocated${b.allocatedOn ? ` ${formatShortDate(b.allocatedOn)}` : ''} · ${where}`;
}

function BookingDetails({
  booking: b,
  executiveLabel,
  canAllocate,
  onAllocate,
}: {
  booking: Detail;
  executiveLabel: string;
  canAllocate: boolean;
  onAllocate: () => void;
}) {
  const { can } = useAuth();
  return (
    <dl className={records.details}>
      <div>
        <dt>Customer</dt>
        <dd>
          <Link href={`/crm/customers/${b.customerId}`} className={records.link}>
            {b.customerName}
          </Link>
          {b.customerPhone ? ` · ${b.customerPhone}` : ''}
        </dd>
      </div>
      <div>
        <dt>Vehicle required</dt>
        <dd>
          {b.model} {b.variant} · <ColourName name={b.colour} />
          {b.fuelType ? ` · ${FUEL_TYPE[b.fuelType]}` : null}
        </dd>
      </div>
      <div>
        <dt>Quotation</dt>
        <dd>
          {b.quotationId ? (
            <Link href={`/sales/quotations/${b.quotationId}`} className={records.link}>
              {b.quotationId}
            </Link>
          ) : (
            '—'
          )}
        </dd>
      </div>
      <div>
        <dt>Total</dt>
        <dd>
          {rupees(b.totalAmount)}
          {b.discount > 0 ? <span className={records.muted}> · after {rupees(b.discount)} discount</span> : null}
        </dd>
      </div>
      <div>
        <dt>Vehicle allocation</dt>
        <dd>
          {b.vehicle && can('vehicles:read') ? (
            <Link href={`/inventory/stock/${b.vehicle.id}`} className={records.link}>
              {allocationText(b)}
            </Link>
          ) : (
            allocationText(b)
          )}
          {canAllocate && !b.vehicleId && (
            <>
              {' · '}
              <button type="button" className={records.linkButton} onClick={onAllocate}>
                Allocate
              </button>
            </>
          )}
        </dd>
      </div>
      <div>
        <dt>Booking date</dt>
        <dd>{formatDate(b.bookingDate)}</dd>
      </div>
      <div>
        <dt>Booking advance</dt>
        <dd>{rupees(b.bookingAmount)}</dd>
      </div>
      <div>
        <dt>Expected delivery</dt>
        <dd>{formatDate(b.expectedDeliveryDate)}</dd>
      </div>
      <div>
        <dt>Sales executive</dt>
        <dd>{executiveLabel}</dd>
      </div>
      {b.notes && (
        <div className={records.wide}>
          <dt>Notes</dt>
          <dd>{b.notes}</dd>
        </div>
      )}
    </dl>
  );
}

function EditBookingForm({
  booking,
  executives,
  onSaved,
  onCancel,
}: {
  booking: Detail;
  executives: SalesExecutive[];
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [initialValues] = useState(() => ({
    expectedDeliveryDate: booking.expectedDeliveryDate,
    salesExecutiveId: booking.salesExecutiveId ?? '',
    notes: booking.notes ?? '',
  }));
  const form = useForm({
    initialValues,
    rules: { expectedDeliveryDate: [rules.required('Expected delivery date')] },
    onSubmit: async (values) => {
      await updateBooking(booking.id, {
        expectedDeliveryDate: values.expectedDeliveryDate,
        salesExecutiveId: nullable(values.salesExecutiveId),
        notes: nullable(values.notes),
      });
      onSaved();
    },
  });
  return (
    <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      <div className={records.formGrid}>
        <TextField label="Expected delivery" type="date" required min={booking.bookingDate} {...form.field('expectedDeliveryDate')} />
        <SelectField label="Sales executive" placeholder="Not assigned" options={executiveOptions(executives, initialValues.salesExecutiveId)} {...form.field('salesExecutiveId')} />
      </div>
      <TextAreaField label="Notes" maxLength={1000} {...form.field('notes')} />
      <p className={records.muted}>The vehicle and price come from the quotation and are not edited here.</p>
      <div className={records.formActions}>
        <Button variant="secondary" onClick={onCancel} disabled={form.submitting}>
          Cancel
        </Button>
        <Button type="submit" loading={form.submitting}>
          Save changes
        </Button>
      </div>
    </form>
  );
}

function CancelBookingForm({ booking, onCancelled, onCancel }: { booking: Detail; onCancelled: () => void; onCancel: () => void }) {
  const [initialValues] = useState({ reason: '' });
  const form = useForm({
    initialValues,
    rules: { reason: [rules.required('Reason'), rules.minLength('Reason', 3)] },
    onSubmit: async (values) => {
      await cancelBooking(booking.id, values.reason.trim());
      onCancelled();
    },
  });
  return (
    <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      <Alert tone="info">
        Cancelling releases {booking.vehicleId ? `vehicle ${booking.vehicleId}` : 'the booking'} and takes it out of the sales pipeline.
        {booking.received > 0 ? ` The ${rupees(booking.received)} received stays on record; any refund is handled by the accounts team.` : ''}
      </Alert>
      <TextAreaField label="Reason" required maxLength={300} placeholder="e.g. Customer chose another model" {...form.field('reason')} />
      <div className={records.formActions}>
        <Button variant="secondary" onClick={onCancel} disabled={form.submitting}>
          Keep booking
        </Button>
        <Button type="submit" variant="danger" loading={form.submitting}>
          Cancel booking
        </Button>
      </div>
    </form>
  );
}
