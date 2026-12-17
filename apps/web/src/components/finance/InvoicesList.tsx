'use client';

import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import type { InvoicePaymentStatus, InvoiceView } from '@erp/shared-types';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Button } from '@/components/ui/Button';
import { Avatar, Code, DataTable, IdentityCell, type Column } from '@/components/ui/DataTable';
import { TextField } from '@/components/ui/FormField';
import { VehicleName } from '@/components/ui/Swatch';
import { TableCard } from '@/components/ui/TableCard';
import { listInvoices } from '@/lib/api/finance';
import { useAuth } from '@/lib/auth/AuthProvider';
import { PAYMENT_STATUS } from '@/lib/finance/labels';
import { formatShortDate, plural } from '@/lib/format';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { useDebouncedValue } from '@/lib/hooks/useDebouncedValue';
import { Balance, BookingLink, InvoiceStatusBadge, rupees } from './shared';
import records from '@/components/ui/Records.module.css';
import { ComboField } from '@/components/ui/ComboField';
import { FilterBar } from '@/components/ui/FilterBar';
import { NewInvoice } from './NewInvoice';
import type { PhoneRow } from '@/components/ui/PhoneList';
import { withShares, type Summary } from '@/components/ui/SummaryCard';
import { monthLabel } from '@/lib/dates';
import { SERIES } from '@/components/charts/palette';

/** One status filter: the payment status of active invoices, or cancelled invoices. */
const STATUS_OPTIONS = [
  { value: 'outstanding', label: 'Not fully paid' },
  ...(Object.keys(PAYMENT_STATUS) as InvoicePaymentStatus[]).map((value) => ({ value, label: PAYMENT_STATUS[value].label })),
  { value: 'cancelled', label: 'Cancelled' },
];

const COLUMNS: Column<InvoiceView>[] = [
  {
    key: 'customer',
    header: 'Customer',
    render: (i) => (
      <IdentityCell
        primary={i.customerName}
        href={`/finance/invoices/${i.id}`}
        secondary={
          <>
            <Code>{i.invoiceNumber}</Code> · {formatShortDate(i.invoiceDate)}
          </>
        }
      />
    ),
  },
  {
    key: 'vehicle',
    header: 'Vehicle',
    render: (i) => (
      <div className={records.nameCell}>
        <span>
          <VehicleName label={i.vehicleLabel} />
        </span>
        <span className={records.secondary}>
          <BookingLink id={i.bookingId} reference={i.bookingReference} />
        </span>
      </div>
    ),
  },
  { key: 'status', header: 'Status', render: (i) => <InvoiceStatusBadge status={i.status} paymentStatus={i.paymentStatus} /> },
  { key: 'total', header: 'Total', align: 'right', render: (i) => rupees(i.totalAmount) },
  {
    key: 'outstanding',
    header: 'Outstanding',
    align: 'right',
    render: (i) => (i.status === 'cancelled' ? <span className={records.muted}>—</span> : <Balance amount={i.outstanding} />),
  },
];

const PHONE: PhoneRow<InvoiceView> = {
  icon: (i) => <Avatar name={i.customerName} />,
  title: (i) => i.customerName,
  detail: (i) => `${i.invoiceNumber} · ${i.vehicleLabel}`,
  value: (i) => rupees(i.totalAmount),
  note: (i) =>
    i.status === 'active' && i.paymentStatus !== 'paid' ? <span className={records.owed}>{rupees(i.outstanding)} due</span> : <InvoiceStatusBadge status={i.status} paymentStatus={i.paymentStatus} />,
  href: (i) => `/finance/invoices/${i.id}`,
  group: (i) => monthLabel(i.invoiceDate),
  groupNote: (rows) => rupees(rows.reduce((sum, i) => sum + (i.status === 'active' ? i.totalAmount : 0), 0)),
};

/** Outstanding amount of the invoices shown, and how much of them has been paid. */
function summarise(rows: InvoiceView[]): Summary {
  const active = rows.filter((i) => i.status === 'active');
  const due = active.reduce((sum, i) => sum + i.outstanding, 0);
  const received = active.reduce((sum, i) => sum + i.totalAmount - i.outstanding, 0);
  return {
    figure: rupees(due),
    unit: 'outstanding',
    aside: plural(rows.length, 'invoice'),
    parts: withShares([
      { label: 'Collected', value: received, colour: SERIES[0] },
      { label: 'Outstanding', value: due, colour: SERIES[1] },
    ]),
  };
}

/** Every invoice with search and filters. ?paymentStatus= presets the payment filter. */
export function InvoicesList() {
  const { can } = useAuth();
  const [creating, setCreating] = useState(false);
  const params = useSearchParams();
  const [search, setSearch] = useState(params.get('search') ?? '');
  const [status, setStatus] = useState(params.get('paymentStatus') ?? params.get('status') ?? '');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const debouncedSearch = useDebouncedValue(search.trim());

  const { state: query, reload } = useApiQuery(
    async (signal) => {
      const outstandingOnly = status === 'outstanding';
      const rows = await listInvoices(
        {
          search: debouncedSearch || undefined,
          status: outstandingOnly ? 'active' : status === 'cancelled' ? 'cancelled' : undefined,
          paymentStatus: status in PAYMENT_STATUS ? (status as InvoicePaymentStatus) : undefined,
          from: from || undefined,
          to: to || undefined,
        },
        signal,
      );
      return outstandingOnly ? rows.filter((i) => i.outstanding > 0) : rows;
    },
    [debouncedSearch, status, from, to],
  );

  const filtered = Boolean(search || status || from || to);
  const clear = () => {
    setSearch('');
    setStatus('');
    setFrom('');
    setTo('');
  };

  return (
    <>
      {creating && <NewInvoice onClose={() => setCreating(false)} />}
      <TableCard
        page
        title="Invoices"
        count={query.status === 'success' ? query.data.length : undefined}
        one="invoice"
        summary={query.status === 'success' ? summarise(query.data) : undefined}
        filters={
          <FilterBar active={filtered} onClear={clear} what="invoices">
            <TextField
              label="Search"
              type="search"
              placeholder="Invoice number, customer, booking or VIN"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <ComboField label="Status" placeholder="All invoices" options={STATUS_OPTIONS} value={status} onChange={(e) => setStatus(e.target.value)} />
            <TextField label="From" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
            <TextField label="To" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
          </FilterBar>
        }
        action={can('invoices:write') ? <Button variant="add" onClick={() => setCreating(true)}>New invoice</Button> : undefined}
      >
        <AsyncContent
          state={query}
          onRetry={reload}
          loadingLabel="Loading invoices…"
          isEmpty={(rows) => rows.length === 0}
          empty={
            <EmptyState onClear={filtered ? clear : undefined} art={filtered ? 'search' : 'papers'} title={filtered ? 'No invoices match these filters' : 'No invoices yet'}>
              {filtered ? 'Try a different search, or clear the filters.'
                : can('invoices:write')
                  ? 'Create one from an allocated or delivered booking with "New invoice".'
                  : undefined}
            </EmptyState>
          }
        >
          {(rows) => <DataTable columns={COLUMNS} phone={PHONE} rows={rows} getRowKey={(i) => i.id} caption="Invoices" isFaded={(i) => i.status === 'cancelled'} />}
        </AsyncContent>
      </TableCard>
    </>
  );
}
