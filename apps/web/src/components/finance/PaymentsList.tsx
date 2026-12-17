'use client';

import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import type { PaymentMode, PaymentView } from '@erp/shared-types';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Button } from '@/components/ui/Button';
import { Avatar, Code, DataTable, IdentityCell, type Column } from '@/components/ui/DataTable';
import { TextField } from '@/components/ui/FormField';
import { TableCard } from '@/components/ui/TableCard';
import { listPayments } from '@/lib/api/finance';
import { useAuth } from '@/lib/auth/AuthProvider';
import { formatShortDate, plural } from '@/lib/format';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { useDebouncedValue } from '@/lib/hooks/useDebouncedValue';
import { PAYMENT_MODE, PAYMENT_PURPOSE, labelOptions } from '@/lib/sales/labels';
import { RecordPayment } from './RecordPayment';
import { BookingLink, InvoiceLink, rupees } from './shared';
import records from '@/components/ui/Records.module.css';
import { ComboField } from '@/components/ui/ComboField';
import { FilterBar } from '@/components/ui/FilterBar';
import type { PhoneRow } from '@/components/ui/PhoneList';
import { largestParts } from '@/components/ui/SummaryCard';
import { monthLabel, monthSpan } from '@/lib/dates';

const COLUMNS: Column<PaymentView>[] = [
  {
    key: 'customer',
    header: 'Customer',
    render: (p) => (
      // Opens what the payment was for, as the customer's name does on Invoices.
      <IdentityCell
        primary={p.customerName}
        href={p.invoiceId ? `/finance/invoices/${encodeURIComponent(p.invoiceId)}` : p.bookingId ? `/sales/bookings/${encodeURIComponent(p.bookingId)}` : undefined}
        secondary={
          <>
            <Code>{p.id}</Code>
            {p.bookingId && (
              <>
                {' · '}
                <BookingLink id={p.bookingId} reference={p.bookingReference} /> · {PAYMENT_PURPOSE[p.purpose ?? 'payment']}
              </>
            )}
          </>
        }
      />
    ),
  },
  { key: 'date', header: 'Received', render: (p) => formatShortDate(p.receivedOn) },
  {
    key: 'invoice',
    header: 'Invoice',
    render: (p) => (p.invoiceId && p.invoiceNumber ? <InvoiceLink id={p.invoiceId} number={p.invoiceNumber} /> : <span className={records.muted}>Not invoiced</span>),
  },
  {
    key: 'mode',
    header: 'Mode',
    render: (p) => (
      <div className={records.nameCell}>
        <span>{PAYMENT_MODE[p.mode]}</span>
        {p.reference && (
          <span className={records.secondary}>
            <Code>{p.reference}</Code>
          </span>
        )}
      </div>
    ),
  },
  { key: 'amount', header: 'Amount', align: 'right', render: (p) => rupees(p.amount) },
];

const PHONE: PhoneRow<PaymentView> = {
  icon: (p) => <Avatar name={p.customerName} />,
  title: (p) => p.customerName,
  detail: (p) => [PAYMENT_MODE[p.mode], p.invoiceNumber ?? p.bookingReference].filter(Boolean).join(' · '),
  value: (p) => rupees(p.amount),
  note: (p) => formatShortDate(p.receivedOn),
  group: (p) => monthLabel(p.receivedOn),
  groupNote: (rows) => rupees(rows.reduce((sum, p) => sum + p.amount, 0)),
};

/** Payment history: every customer receipt, newest first, with search and filters. */
export function PaymentsList() {
  const params = useSearchParams();
  const { can } = useAuth();
  // Recording needs the booking list too.
  const canRecord = can('payments:write') && can('bookings:read');
  const [recording, setRecording] = useState(false);
  const [notice, setNotice] = useState<string>();
  const [search, setSearch] = useState(params.get('search') ?? '');
  const [mode, setMode] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const debouncedSearch = useDebouncedValue(search.trim());

  const { state: query, reload } = useApiQuery(
    (signal) =>
      listPayments(
        { search: debouncedSearch || undefined, mode: (mode as PaymentMode) || undefined, from: from || undefined, to: to || undefined },
        signal,
      ),
    [debouncedSearch, mode, from, to],
  );

  const filtered = Boolean(search || mode || from || to);
  const clear = () => {
    setSearch('');
    setMode('');
    setFrom('');
    setTo('');
  };
  const total = query.status === 'success' ? query.data.reduce((sum, p) => sum + p.amount, 0) : 0;

  return (
    <>
      {notice && <Alert tone="success">{notice}</Alert>}
      {recording && (
        <RecordPayment
          onClose={() => setRecording(false)}
          onSaved={(text) => {
            setRecording(false);
            setNotice(text);
            reload();
          }}
        />
      )}
      <TableCard
        page
        title="Payments"
        count={query.status === 'success' ? query.data.length : undefined}
        one="payment"
        note={query.status === 'success' && `${rupees(total)} received`}
        summary={
          query.status === 'success'
            ? {
                figure: rupees(total),
                aside: [monthSpan(query.data.map((p) => p.receivedOn)), plural(query.data.length, 'payment')].filter(Boolean).join(' · '),
                parts: largestParts(query.data, (p) => PAYMENT_MODE[p.mode], (p) => p.amount, { share: true }),
              }
            : undefined
        }
        action={
          canRecord ? (
            <Button variant="add" onClick={() => (setNotice(undefined), setRecording(true))}>
              Record payment
            </Button>
          ) : undefined
        }
        filters={
          <FilterBar active={filtered} onClear={clear} what="payments">
            <TextField
              label="Search"
              type="search"
              placeholder="Customer, booking, invoice or reference"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <ComboField label="Mode" placeholder="All modes" options={labelOptions(PAYMENT_MODE)} value={mode} onChange={(e) => setMode(e.target.value)} />
            <TextField label="From" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
            <TextField label="To" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
          </FilterBar>
        }
      >
        <AsyncContent
          state={query}
          onRetry={reload}
          loadingLabel="Loading payments…"
          isEmpty={(rows) => rows.length === 0}
          empty={
            <EmptyState onClear={filtered ? clear : undefined} art={filtered ? 'search' : 'papers'} title={filtered ? 'No payments match these filters' : 'No payments yet'}>
              {filtered ? 'Try a different search, or clear the filters.' : canRecord ? 'Record one with "Record payment".' : 'Payments are recorded on an invoice or a booking.'}
            </EmptyState>
          }
        >
          {(rows) => <DataTable columns={COLUMNS} phone={PHONE} rows={rows} getRowKey={(p) => p.id} caption="Payments" />}
        </AsyncContent>
      </TableCard>
    </>
  );
}
