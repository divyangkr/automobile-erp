'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { PaymentMode, QuotationStatusRequest, QuotationView, SalesExecutive } from '@erp/shared-types';
import { bodyOf, CarIcon } from '@/components/charts/CarIcon';
import { JourneyTrack } from '@/components/charts/JourneyTrack';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent } from '@/components/ui/AsyncStates';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { FieldGroup, RupeeField, SelectField, TextField } from '@/components/ui/FormField';
import { executiveName, executiveOptions, optional, useSalesExecutives } from '@/components/crm/shared';
import { errorMessage } from '@/lib/api/client';
import { convertQuotation, deleteQuotation, getQuotation, setQuotationStatus } from '@/lib/api/sales';
import { useAuth } from '@/lib/auth/AuthProvider';
import { localToday } from '@/lib/dashboard/date-range';
import { formatDate } from '@/lib/format';
import { useForm } from '@/lib/forms/useForm';
import { rules } from '@/lib/forms/validation';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { FUEL_TYPE } from '@/lib/inventory/labels';
import { PAYMENT_MODE, SALES_PAYMENT_MODES, labelOptions } from '@/lib/sales/labels';
import { QuotationForm } from './QuotationForm';
import { SendQuotation } from './SendQuotation';
import { PriceTable, QuotationStatusBadge, addDays, availabilityText, catalogueKey, findCatalogueItem, rupees, useCatalogue } from './shared';
import records from '@/components/ui/Records.module.css';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { NextStep } from '@/components/ui/NextStep';
import { RowMenu } from '@/components/ui/RowMenu';
import { ColourName } from '@/components/ui/Swatch';


interface Notice {
  tone: 'success' | 'error' | 'info';
  text: string;
}

/** One quotation: details, price, edit, status changes, and conversion into a booking. */
export function QuotationDetail({ id, created = false, unsent = false }: { id: string; created?: boolean; unsent?: boolean }) {
  const confirm = useConfirm();
  const { can } = useAuth();
  const router = useRouter();
  const executives = useSalesExecutives();
  const { state, reload } = useApiQuery((signal) => getQuotation(id, signal), [id], { keepData: true });
  const [editing, setEditing] = useState(false);
  const [converting, setConverting] = useState(false);
  const [notice, setNotice] = useState<Notice | undefined>(created ? { tone: 'success', text: 'Quotation created.' } : undefined);
  const [busy, setBusy] = useState(false);
  const canWrite = can('bookings:write');
  const canSend = canWrite && can('customers:write');
  /** Opened when a new one could not be sent by itself, and from "Send to customer". */
  const [sending, setSending] = useState(unsent);

  const changeStatus = async (q: QuotationView, status: QuotationStatusRequest['status'], ask?: string) => {
    if (ask && !(await confirm({ title: ask, confirmLabel: 'Mark rejected', tone: 'danger' }))) return;
    setBusy(true);
    setNotice(undefined);
    try {
      await setQuotationStatus(q.id, status);
      setNotice({
        tone: status === 'rejected' ? 'info' : 'success',
        text:
          status === 'accepted'
            ? 'Quotation accepted. It can now be converted into a booking.'
            : status === 'sent'
              ? 'Marked as sent to the customer.'
              : status === 'rejected'
                ? 'Quotation marked rejected.'
                : 'Quotation marked expired.',
      });
      reload();
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  const remove = async (q: QuotationView) => {
    if (!(await confirm({ title: `Delete quotation ${q.id}?`, message: `For ${q.customerName}. This cannot be undone.`, confirmLabel: 'Delete quotation', tone: 'danger' }))) return;
    setBusy(true);
    try {
      await deleteQuotation(q.id);
      router.push('/sales/quotations');
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error) });
      setBusy(false);
    }
  };

  const notFound = state.status === 'error' && /not found/i.test(state.message);

  return (
    <>
      <Link href="/sales/quotations" className={records.back}>
        ← All quotations
      </Link>
      {notFound ? (
        <Alert tone="error" title="Quotation not found">
          There is no quotation with ID {id}. It may have been deleted.
        </Alert>
      ) : (
        <AsyncContent state={state} onRetry={reload} loadingLabel="Loading quotation…">
          {(q) => {
            const today = localToday();
            const open = q.status === 'draft' || q.status === 'sent';
            // Lapsed by date (not marked expired by hand): editing "Valid until" reopens it.
            const lapsed = q.status === 'expired' && q.validUntil < today;
            const editable = canWrite && (open || lapsed);
            return (
              <div className={records.stack}>
                <div className={records.titleRow}>
                  <h1 className={records.heading}>Quotation {q.id}</h1>
                  <QuotationStatusBadge status={q.status} booked={Boolean(q.bookingId)} />
                  <span className={records.muted}>
                    {q.model} {q.variant} for {q.customerName}
                  </span>
                  <div className={records.titleActions}>
                    {canWrite && q.status === 'draft' && (
                      <Button size="sm" variant="secondary" onClick={() => void changeStatus(q, 'accepted')} disabled={busy}>
                        Customer accepted
                      </Button>
                    )}
                    {editable && !lapsed && (
                      <Button size="sm" variant="secondary" onClick={() => setEditing(true)} disabled={busy}>
                        Edit
                      </Button>
                    )}
                    <RowMenu
                      label={`More actions for quotation ${q.id}`}
                      disabled={busy}
                      items={[
                        canWrite && open && { label: 'Customer rejected', onSelect: () => void changeStatus(q, 'rejected', `Mark quotation ${q.id} as rejected by ${q.customerName}?`), danger: true },
                        can('bookings:delete') && !q.bookingId && { label: 'Delete', onSelect: () => void remove(q), danger: true },
                      ]}
                    />
                  </div>
                </div>

                {q.bookingId ? (
                  <NextStep title="Continue on the booking" detail="This quotation became a booking">
                    <ButtonLink href={`/sales/bookings/${q.bookingId}`}>Open booking</ButtonLink>
                  </NextStep>
                ) : q.status === 'accepted' ? (
                  <NextStep title="Create the booking" detail={canWrite ? 'Take the booking advance and agree a delivery date' : 'Accepted and waiting to be booked by the sales team'}>
                    {canWrite && <Button onClick={() => setConverting(true)}>Create booking</Button>}
                  </NextStep>
                ) : canWrite && q.status === 'draft' ? (
                  <NextStep title="Send it to the customer" detail={canSend ? 'On WhatsApp, or mark it sent if you sent it another way' : 'Then mark it sent here'}>
                    <Button variant={canSend ? 'secondary' : 'primary'} onClick={() => void changeStatus(q, 'sent')} disabled={busy}>
                      Mark sent
                    </Button>
                    {canSend && (
                      <Button onClick={() => setSending(true)} disabled={busy}>
                        Send to customer
                      </Button>
                    )}
                  </NextStep>
                ) : canWrite && q.status === 'sent' ? (
                  <NextStep title="Get the customer's answer" detail={`Valid until ${formatDate(q.validUntil)}`}>
                    <Button onClick={() => void changeStatus(q, 'accepted')} disabled={busy}>
                      Customer accepted
                    </Button>
                  </NextStep>
                ) : lapsed ? (
                  <NextStep title="Reopen it if the customer is still interested" detail={`Lapsed on ${formatDate(q.validUntil)}${canWrite ? '. Edit it and move "Valid until" forward' : ''}`}>
                    {canWrite && (
                      <Button onClick={() => setEditing(true)} disabled={busy}>
                        Edit
                      </Button>
                    )}
                  </NextStep>
                ) : null}

                {q.status !== 'rejected' && q.status !== 'expired' && <QuotationJourney quotation={q} />}

                {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
                {sending && canSend && q.status === 'draft' && (
                  <Modal title="Send to the customer?" description={`${q.id} · ${q.model} ${q.variant}`} onClose={() => setSending(false)}>
                    <SendQuotation
                      quotationId={q.id}
                      onClose={() => setSending(false)}
                      onSent={(text) => {
                        setSending(false);
                        setNotice({ tone: 'success', text });
                        reload();
                      }}
                    />
                  </Modal>
                )}
                {converting && (
                  <Modal title={`Book quotation ${q.id}`} description={`${q.customerName} · ${q.model} ${q.variant}`} onClose={() => setConverting(false)}>
                    <ConvertForm
                      quotation={q}
                      executives={executives}
                      onCancel={() => setConverting(false)}
                      onBooked={(bookingId) => router.push(`/sales/bookings/${bookingId}?created=1`)}
                    />
                  </Modal>
                )}

                <div className={records.columns}>
                <Card title="Quotation details">
                  {editing && (
                    <Modal title={`Edit quotation ${q.id}`} size="lg" onClose={() => setEditing(false)}>
                      <QuotationForm
                        quotation={q}
                        executives={executives}
                        onCancel={() => setEditing(false)}
                        onSaved={(saved, notSent) => {
                          setEditing(false);
                          setSending(notSent);
                          setNotice({ tone: 'success', text: saved.status === 'sent' && q.status === 'draft' ? 'Quotation saved and sent.' : 'Quotation saved.' });
                          reload();
                        }}
                      />
                    </Modal>
                  )}
                  <QuotationDetails quotation={q} executiveLabel={executiveName(executives, q.salesExecutiveId)} />
                </Card>

                <Card title="Price">
                  <PriceTable price={q} total={q.totalAmount} />
                </Card>
                </div>
              </div>
            );
          }}
        </AsyncContent>
      )}
    </>
  );
}

function QuotationDetails({ quotation: q, executiveLabel }: { quotation: QuotationView; executiveLabel: string }) {
  return (
    <dl className={records.details}>
      <div>
        <dt>{q.customerId ? 'Customer' : 'Lead'}</dt>
        <dd>
          <Link href={q.customerId ? `/crm/customers/${q.customerId}` : `/crm/leads/${q.leadId}`} className={records.link}>
            {q.customerName}
          </Link>
          {q.customerPhone ? ` · ${q.customerPhone}` : ''}
        </dd>
      </div>
      <div>
        <dt>Vehicle</dt>
        <dd>
          {q.model} {q.variant}
          {q.fuelType ? ` · ${FUEL_TYPE[q.fuelType]}` : null}
        </dd>
      </div>
      <div>
        <dt>Colour</dt>
        <dd>{q.colour ? <ColourName name={q.colour} /> : 'Not decided yet'}</dd>
      </div>
      <div>
        <dt>Quotation date</dt>
        <dd>{formatDate(q.quotationDate)}</dd>
      </div>
      <div>
        <dt>Valid until</dt>
        <dd>{formatDate(q.validUntil)}</dd>
      </div>
      <div>
        <dt>Sales executive</dt>
        <dd>{executiveLabel}</dd>
      </div>
      {q.notes && (
        <div className={records.wide}>
          <dt>Notes</dt>
          <dd>{q.notes}</dd>
        </div>
      )}
    </dl>
  );
}

/** Book an accepted quotation: date, advance, expected delivery, colour. */
export function ConvertForm({
  quotation,
  executives,
  onBooked,
  onCancel,
}: {
  quotation: QuotationView;
  executives: SalesExecutive[];
  onBooked: (bookingId: string) => void;
  onCancel: () => void;
}) {
  const catalogue = useCatalogue();
  const item = catalogue.state.status === 'success' ? findCatalogueItem(catalogue.state.data, catalogueKey(quotation)) : undefined;
  const [initialValues] = useState(() => {
    const today = localToday();
    return {
      bookingDate: today,
      bookingAmount: '',
      paymentMode: 'upi',
      paymentReference: '',
      colour: quotation.colour ?? '',
      expectedDeliveryDate: addDays(today, 30),
      salesExecutiveId: quotation.salesExecutiveId ?? '',
    };
  });
  const form = useForm({
    initialValues,
    rules: {
      bookingDate: [rules.required('Booking date')],
      bookingAmount: [
        rules.required('Booking advance'),
        (v) => (/^\d+$/.test(v.trim()) && Number(v) >= 1 ? undefined : 'Booking advance must be a whole number of rupees'),
        (v) => (Number(v) <= quotation.totalAmount ? undefined : 'The booking advance cannot be more than the quotation total'),
      ],
      colour: [rules.required('Colour')],
      expectedDeliveryDate: [rules.required('Expected delivery date')],
    },
    onSubmit: async (values) => {
      const booking = await convertQuotation(quotation.id, {
        bookingDate: values.bookingDate,
        bookingAmount: Number(values.bookingAmount),
        paymentMode: values.paymentMode as PaymentMode,
        paymentReference: optional(values.paymentReference),
        colour: quotation.colour ? undefined : values.colour,
        expectedDeliveryDate: values.expectedDeliveryDate,
        salesExecutiveId: optional(values.salesExecutiveId),
      });
      onBooked(booking.id);
    },
  });

  return (
    <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      {item && (
        <Alert tone={item.available > 0 ? 'info' : 'error'}>
          {quotation.model} {quotation.variant}: {availabilityText(item)}.{' '}
          {item.available > 0 ? `${item.available} free to book.` : 'No vehicle is free to book; wait for stock to arrive.'}
        </Alert>
      )}
      <div className={records.formGrid}>
        <FieldGroup title="Dates">
          <TextField label="Booking date" type="date" required min={quotation.quotationDate} max={localToday()} {...form.field('bookingDate')} />
          <TextField
            label="Expected delivery"
            type="date"
            required
            min={form.values.bookingDate}
            {...form.field('expectedDeliveryDate')}
          />
        </FieldGroup>
        <FieldGroup title="Booking payment">
          <RupeeField
            label="Booking advance (₹)"
            required
            hint={`Collected now; at most ${rupees(quotation.totalAmount)}`}
            {...form.field('bookingAmount')}
          />
          <SelectField label="Payment mode" required options={labelOptions(PAYMENT_MODE, SALES_PAYMENT_MODES)} {...form.field('paymentMode')} />
          <TextField label="Payment reference" maxLength={100} placeholder="UTR, cheque or receipt number" {...form.field('paymentReference')} />
        </FieldGroup>
        <FieldGroup title="Car and salesperson">
          {quotation.colour ? (
            <TextField label="Colour" value={quotation.colour} disabled readOnly />
          ) : (
            <SelectField
              label="Colour"
              required
              placeholder="Choose a colour"
              options={(item?.colours ?? []).map((c) => ({ value: c, label: c }))}
              {...form.field('colour')}
            />
          )}
          <SelectField label="Sales executive" placeholder="Not assigned" options={executiveOptions(executives, initialValues.salesExecutiveId)} {...form.field('salesExecutiveId')} />
        </FieldGroup>
      </div>
      <div className={records.formActions}>
        <Button variant="secondary" onClick={onCancel} disabled={form.submitting}>
          Cancel
        </Button>
        <Button type="submit" loading={form.submitting}>
          Create booking
        </Button>
      </div>
    </form>
  );
}

/** Draft to booking. Rejected and expired quotations have left this road. */
function QuotationJourney({ quotation: q }: { quotation: QuotationView }) {
  const accepted = q.status === 'accepted';
  return (
    <Card>
      <JourneyTrack
        label="Quotation progress"
        steps={[
          { label: 'Drafted', done: true, note: formatDate(q.quotationDate) },
          { label: 'Sent', done: q.status !== 'draft', note: accepted ? undefined : `Valid to ${formatDate(q.validUntil)}` },
          { label: 'Accepted', done: accepted },
          { label: 'Booked', done: Boolean(q.bookingId) },
        ]}
        marker={<CarIcon body={bodyOf(q.model)} width={44} />}
      />
    </Card>
  );
}
