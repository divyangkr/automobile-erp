'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { BookingView, Customer, QuotationView } from '@erp/shared-types';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Code, DataTable, IdentityCell, type Column } from '@/components/ui/DataTable';
import { errorMessage } from '@/lib/api/client';
import { customersApi, listLeads } from '@/lib/api/crm';
import { listCustomerBookings, listQuotations } from '@/lib/api/sales';
import { useAuth } from '@/lib/auth/AuthProvider';
import { LEAD_SOURCE } from '@/lib/crm/labels';
import { localToday } from '@/lib/dashboard/date-range';
import { formatDate, formatInr, formatShortDate, plural } from '@/lib/format';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { CustomerForm } from './CustomerForm';
import { ActivityCard, pendingStep, useActivity, type StoryEvent } from './Activity';
import { dealEvents } from './dealEvents';
import { useSalesExecutives } from './shared';
import { Balance, BOOKING_PHONE, BookingStatusCell, QuotationStatusBadge, rupees } from '@/components/sales/shared';
import styles from '@/components/ui/Records.module.css';
import hero from './ProfileHero.module.css';
import { initials } from '@/lib/auth/permissions';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { NextStep } from '@/components/ui/NextStep';
import { RowMenu } from '@/components/ui/RowMenu';
import { ColourName } from '@/components/ui/Swatch';
import { NewQuotation } from '@/components/sales/NewQuotation';
import type { PhoneRow } from '@/components/ui/PhoneList';
import { bodyOf, CarIcon } from '@/components/charts/CarIcon';

const QUOTATION_PHONE: PhoneRow<QuotationView> = {
  icon: (q) => <CarIcon body={bodyOf(q.model)} width={38} />,
  title: (q) => `${q.model} ${q.variant}`,
  detail: (q) => `${q.id} · ${formatShortDate(q.quotationDate)}`,
  value: (q) => rupees(q.totalAmount),
  note: (q) => <QuotationStatusBadge status={q.status} booked={Boolean(q.bookingId)} />,
  href: (q) => `/sales/quotations/${q.id}`,
};

/** One customer: profile, their story (enquiries, follow-ups, test drives, bookings), quotations and bookings. */
export function CustomerProfile({ id }: { id: string }) {
  const confirm = useConfirm();
  const { can } = useAuth();
  const router = useRouter();
  const executives = useSalesExecutives();
  const customer = useApiQuery((signal) => customersApi.get(id, signal), [id], { keepData: true });
  const leads = useApiQuery((signal) => listLeads({ customerId: id }, signal), [id], { keepData: true, enabled: can('leads:read') });
  const activity = useActivity({ contact: { customerId: id }, executives, onChanged: leads.reload });
  const canSeeBookings = can('bookings:read');
  const bookings = useApiQuery((signal) => listCustomerBookings(id, signal), [id], { enabled: canSeeBookings });
  const quotations = useApiQuery((signal) => listQuotations({ customerId: id }, signal), [id], { enabled: canSeeBookings });
  const [editing, setEditing] = useState(false);
  const [quoting, setQuoting] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string }>();
  const [deleting, setDeleting] = useState(false);

  const remove = async (c: Customer) => {
    if (!(await confirm({ title: `Delete ${c.fullName}?`, message: 'The customer record is removed. This cannot be undone.', confirmLabel: 'Delete customer', tone: 'danger' }))) return;
    setDeleting(true);
    setNotice(undefined);
    try {
      await customersApi.remove(c.id);
      router.push('/crm/customers');
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error) });
      setDeleting(false);
    }
  };

  const notFound = customer.state.status === 'error' && /not found/i.test(customer.state.message);

  const bookingColumns: Column<BookingView>[] = [
    {
      key: 'booking',
      header: 'Booking',
      render: (b) => (
        <IdentityCell primary={<Code>{b.reference}</Code>} href={`/sales/bookings/${b.id}`} secondary={formatShortDate(b.bookingDate)} />
      ),
    },
    { key: 'vehicle', header: 'Vehicle', wrap: true, render: (b) => <>{b.model} {b.variant} · <ColourName name={b.colour} /></> },
    { key: 'payable', header: 'Payable', align: 'right', render: (b) => rupees(b.payable) },
    {
      key: 'outstanding',
      header: 'Outstanding',
      align: 'right',
      render: (b) => (b.status === 'cancelled' ? <span className={styles.muted}>—</span> : <Balance amount={b.outstanding} />),
    },
    { key: 'status', header: 'Status', render: (b) => <BookingStatusCell booking={b} /> },
  ];

  const quotationColumns: Column<QuotationView>[] = [
    {
      key: 'quotation',
      header: 'Quotation',
      render: (q) => (
        <IdentityCell primary={<Code>{q.id}</Code>} href={`/sales/quotations/${q.id}`} secondary={formatShortDate(q.quotationDate)} />
      ),
    },
    { key: 'vehicle', header: 'Vehicle', wrap: true, render: (q) => <>{q.model} {q.variant}{q.colour && <> · <ColourName name={q.colour} /></>}</> },
    { key: 'total', header: 'On-road total', align: 'right', render: (q) => rupees(q.totalAmount) },
    { key: 'valid', header: 'Valid until', render: (q) => formatShortDate(q.validUntil) },
    { key: 'status', header: 'Status', render: (q) => <QuotationStatusBadge status={q.status} booked={Boolean(q.bookingId)} /> },
  ];

  const accepted = quotations.state.status === 'success' ? quotations.state.data.find((q) => q.status === 'accepted' && !q.bookingId) : undefined;
  const first = can('leads:write') ? activity.pending[0] : undefined;

  // The parts of the story kept in other modules: enquiries, quotations, and each booking's steps.
  const events: StoryEvent[] = [
    ...(leads.state.status === 'success' ? leads.state.data : []).flatMap((l) => [
      {
        key: l.id,
        date: l.enquiryDate,
        title: (
          <>
            Enquiry:{' '}
            <Link href={`/crm/leads/${l.id}`} className={styles.link}>
              {l.modelOfInterest ?? 'no model chosen'}
            </Link>
          </>
        ),
        detail: `${l.id} · ${LEAD_SOURCE[l.source]}`,
        rank: 0,
      },
      ...(l.convertedOn ? [{ key: `${l.id}-converted`, date: l.convertedOn, title: 'Became a customer', rank: 2 }] : []),
    ]),
    ...dealEvents(
      quotations.state.status === 'success' ? quotations.state.data : [],
      bookings.state.status === 'success' ? bookings.state.data : [],
    ),
  ];

  // Purchase history: delivered bookings are the vehicles this customer has bought.
  const purchases = bookings.state.status === 'success' ? bookings.state.data.filter((b) => b.status === 'completed') : [];

  return (
    <>
      <Link href="/crm/customers" className={styles.back}>
        ← All customers
      </Link>
      {notFound ? (
        <Alert tone="error" title="Customer not found">
          There is no customer with ID {id}. It may have been deleted.
        </Alert>
      ) : (
        <AsyncContent state={customer.state} onRetry={customer.reload} loadingLabel="Loading customer…">
          {(c) => (
            <div className={styles.stack}>
              <section className={hero.hero} aria-label="Customer profile">
                <div className={hero.cover} />
                <div className={hero.head}>
                  <div className={hero.picture} aria-hidden="true">
                    {initials(c.fullName)}
                  </div>
                  <div className={hero.identity}>
                    <div className={hero.nameRow}>
                      <h1 className={hero.name}>{c.fullName}</h1>
                    </div>
                    <p className={hero.sub}>
                      {[c.id, c.city, purchases.length > 0 && plural(purchases.length, 'vehicle') + ' bought'].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <div className={hero.actions}>
                    {can('customers:write') && (
                      <Button size="sm" variant="secondary" onClick={() => setEditing(true)} disabled={deleting}>
                        Edit profile
                      </Button>
                    )}
                    <RowMenu
                      label={`More actions for ${c.fullName}`}
                      disabled={deleting}
                      items={[can('customers:delete') && { label: 'Delete', onSelect: () => void remove(c), danger: true }]}
                    />
                  </div>
                </div>
                <dl className={hero.details}>
                  <div>
                    <dt>Phone</dt>
                    <dd>{c.phone}</dd>
                  </div>
                  <div>
                    <dt>Email</dt>
                    <dd>{c.email ?? '—'}</dd>
                  </div>
                  <div>
                    <dt>City</dt>
                    <dd>{c.city ?? '—'}</dd>
                  </div>
                  <div>
                    <dt>Customer since</dt>
                    <dd>{formatDate(localToday(new Date(c.createdAt)))}</dd>
                  </div>
                  <div>
                    <dt>Address</dt>
                    <dd>{c.address ?? '—'}</dd>
                  </div>
                </dl>
              </section>

              {accepted && can('bookings:write') ? (
                <NextStep title="Turn the accepted quotation into a booking" detail={`${accepted.id} · ${accepted.model} ${accepted.variant}`}>
                  <ButtonLink href={`/sales/quotations/${accepted.id}`}>Open quotation</ButtonLink>
                </NextStep>
              ) : first ? (
                <NextStep {...pendingStep(first)}>
                  <Button onClick={first.complete}>{first.button}</Button>
                </NextStep>
              ) : null}

              {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

              {quoting && <NewQuotation customerId={c.id} onClose={() => setQuoting(false)} />}
              {editing && (
                <Modal title="Edit profile" onClose={() => setEditing(false)}>
                  <CustomerForm
                    customer={c}
                    onCancel={() => setEditing(false)}
                    onSaved={() => {
                      setEditing(false);
                      setNotice({ tone: 'success', text: 'Profile saved.' });
                      customer.reload();
                    }}
                  />
                </Modal>
              )}

              {can('leads:read') && <ActivityCard activity={activity} canSchedule events={events} />}

              {canSeeBookings && (
                <Card
                  title="Quotations"
                  actions={
                    can('bookings:write') ? (
                      <Button size="sm" variant="secondary" onClick={() => setQuoting(true)}>
                        New quotation
                      </Button>
                    ) : undefined
                  }
                  flush
                >
                  <AsyncContent
                    state={quotations.state}
                    onRetry={quotations.reload}
                    loadingLabel="Loading quotations…"
                    isEmpty={(rows) => rows.length === 0}
                    empty={<EmptyState art="papers" title="No quotations yet" />}
                  >
                    {(rows) => <DataTable compact columns={quotationColumns} phone={QUOTATION_PHONE} rows={rows} getRowKey={(q) => q.id} caption="Quotations" isFaded={(q) => !q.bookingId && (q.status === 'rejected' || q.status === 'expired')} />}
                  </AsyncContent>
                </Card>
              )}

              {canSeeBookings && (
                <Card
                  title="Bookings and purchases"
                  tag={
                    purchases.length > 0
                      ? [{ label: `${plural(purchases.length, 'vehicle')} bought`, tone: 'success' }, formatInr(purchases.reduce((sum, b) => sum + b.payable, 0))]
                      : undefined
                  }
                  flush
                >
                  <AsyncContent
                    state={bookings.state}
                    onRetry={bookings.reload}
                    loadingLabel="Loading bookings…"
                    isEmpty={(rows) => rows.length === 0}
                    empty={<EmptyState art="road" title="No bookings yet" />}
                  >
                    {(rows) => <DataTable compact columns={bookingColumns} phone={{ ...BOOKING_PHONE, title: (b) => `${b.model} ${b.variant}`, detail: (b) => `${b.reference} · ${b.colour}` }} rows={rows} getRowKey={(b) => b.id} caption="Bookings" isFaded={(b) => b.status === 'cancelled'} />}
                  </AsyncContent>
                </Card>
              )}
            </div>
          )}
        </AsyncContent>
      )}
    </>
  );
}
