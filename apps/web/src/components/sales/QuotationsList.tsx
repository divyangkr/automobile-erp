'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import type { QuotationStatus, QuotationView } from '@erp/shared-types';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Button } from '@/components/ui/Button';
import { Code, DataTable, IdentityCell, type Column } from '@/components/ui/DataTable';
import { TextField } from '@/components/ui/FormField';
import { TableCard } from '@/components/ui/TableCard';
import { listQuotations } from '@/lib/api/sales';
import { useAuth } from '@/lib/auth/AuthProvider';
import { formatInr, formatShortDate } from '@/lib/format';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { useDebouncedValue } from '@/lib/hooks/useDebouncedValue';
import { QUOTATION_STATUS, labelOptions } from '@/lib/sales/labels';
import { executiveName, staffFilterOptions, useSalesExecutives } from '@/components/crm/shared';
import { QuotationStatusBadge, rupees } from './shared';
import records from '@/components/ui/Records.module.css';
import { ColourName } from '@/components/ui/Swatch';
import { ComboField } from '@/components/ui/ComboField';
import { FilterBar } from '@/components/ui/FilterBar';
import { NewQuotation } from './NewQuotation';
import type { PhoneRow } from '@/components/ui/PhoneList';
import type { Summary } from '@/components/ui/SummaryCard';
import { NEUTRAL, SERIES, STATUS } from '@/components/charts/palette';
import { bodyOf, CarIcon } from '@/components/charts/CarIcon';

const STATUS_FILTERS = [{ value: 'open', label: 'Open (draft or sent)' }, ...labelOptions(QUOTATION_STATUS)];
const BOOKED_FILTERS = [
  { value: 'booked', label: 'Booked' },
  { value: 'not_booked', label: 'Not booked' },
];

const PHONE: PhoneRow<QuotationView> = {
  icon: (q) => <CarIcon body={bodyOf(q.model)} width={38} />,
  title: (q) => q.customerName,
  detail: (q) => `${q.model} ${q.variant} · ${formatShortDate(q.quotationDate)}`,
  value: (q) => rupees(q.totalAmount),
  note: (q) => <QuotationStatusBadge status={q.status} booked={Boolean(q.bookingId)} />,
  href: (q) => `/sales/quotations/${q.id}`,
};

function summarise(rows: QuotationView[]): Summary {
  const open = rows.filter((q) => q.status === 'draft' || q.status === 'sent');
  const accepted = rows.filter((q) => q.status === 'accepted' && !q.bookingId).length;
  const booked = rows.filter((q) => q.bookingId).length;
  return {
    figure: String(open.length),
    unit: 'open',
    aside: `${formatInr(open.reduce((sum, q) => sum + q.totalAmount, 0))} quoted`,
    parts: [
      { label: 'Open', value: open.length, colour: SERIES[0] },
      { label: 'To book', value: accepted, colour: SERIES[1] },
      { label: 'Booked', value: booked, colour: STATUS.good },
      { label: 'Closed', value: rows.length - open.length - accepted - booked, colour: NEUTRAL },
    ],
  };
}

/** Quotations with search and filters. ?status= presets the status filter (used by the overview). */
export function QuotationsList() {
  const { can } = useAuth();
  const [creating, setCreating] = useState(false);
  const params = useSearchParams();
  const executives = useSalesExecutives();

  const [search, setSearch] = useState(params.get('search') ?? '');
  const [status, setStatus] = useState(params.get('status') ?? '');
  const [executiveId, setExecutiveId] = useState('');
  const [booked, setBooked] = useState('');
  const debouncedSearch = useDebouncedValue(search.trim());

  const { state, reload } = useApiQuery(
    async (signal) => {
      const rows = await listQuotations(
        { search: debouncedSearch || undefined, status: status && status !== 'open' ? (status as QuotationStatus) : undefined },
        signal,
      );
      return rows.filter(
        (q) =>
          (status !== 'open' || q.status === 'draft' || q.status === 'sent') &&
          (!executiveId || q.salesExecutiveId === executiveId) &&
          (!booked || (booked === 'booked') === Boolean(q.bookingId)),
      );
    },
    [debouncedSearch, status, executiveId, booked],
  );

  const filtered = Boolean(search || status || executiveId || booked);
  const clear = () => {
    setSearch('');
    setStatus('');
    setExecutiveId('');
    setBooked('');
  };

  const columns: Column<QuotationView>[] = [
    {
      key: 'customer',
      header: 'Customer',
      render: (q) => (
        <IdentityCell
          primary={q.customerName}
          href={`/sales/quotations/${q.id}`}
          secondary={
            <>
              <Code>{q.id}</Code> · {formatShortDate(q.quotationDate)}
            </>
          }
        />
      ),
    },
    {
      key: 'vehicle',
      header: 'Vehicle',
      wrap: true,
      render: (q) => (
        <div className={records.nameCell}>
          <span>
            {q.model} {q.variant}
          </span>
          <span className={records.secondary}>{q.colour ? <ColourName name={q.colour} /> : 'Colour not chosen'}</span>
        </div>
      ),
    },
    { key: 'total', header: 'On-road total', align: 'right', render: (q) => rupees(q.totalAmount) },
    { key: 'valid', header: 'Valid until', render: (q) => formatShortDate(q.validUntil) },
    { key: 'executive', header: 'Sales executive', render: (q) => executiveName(executives, q.salesExecutiveId) },
    {
      key: 'status',
      header: 'Status',
      render: (q) =>
        q.bookingId ? (
          <Link href={`/sales/bookings/${q.bookingId}`} aria-label={`Booked: open booking ${q.bookingId}`}>
            <QuotationStatusBadge status={q.status} booked />
          </Link>
        ) : (
          <QuotationStatusBadge status={q.status} />
        ),
    },
  ];

  return (
    <>
      {creating && <NewQuotation onClose={() => setCreating(false)} />}
      <TableCard
        page
        title="Quotations"
        count={state.status === 'success' ? state.data.length : undefined}
        one="quotation"
        summary={state.status === 'success' ? summarise(state.data) : undefined}
        filters={
          <FilterBar active={filtered} onClear={clear} what="quotations">
            <TextField
              label="Search"
              type="search"
              placeholder="Customer, phone, model or quotation ID"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <ComboField label="Status" placeholder="All statuses" options={STATUS_FILTERS} value={status} onChange={(e) => setStatus(e.target.value)} />
            <ComboField
              label="Sales executive"
              placeholder="All executives"
              options={staffFilterOptions(executives)}
              value={executiveId}
              onChange={(e) => setExecutiveId(e.target.value)}
            />
            <ComboField label="Booking" placeholder="Booked or not" options={BOOKED_FILTERS} value={booked} onChange={(e) => setBooked(e.target.value)} />
          </FilterBar>
        }
        action={can('bookings:write') ? <Button variant="add" onClick={() => setCreating(true)}>New quotation</Button> : undefined}
      >
        <AsyncContent
          state={state}
          onRetry={reload}
          loadingLabel="Loading quotations…"
          isEmpty={(rows) => rows.length === 0}
          empty={
            <EmptyState onClear={filtered ? clear : undefined} art={filtered ? 'search' : 'papers'} title={filtered ? 'No quotations match these filters' : 'No quotations yet'}>
              {filtered ? 'Try a different search, or clear the filters.' : can('bookings:write') ? 'Price a vehicle for a customer with "New quotation".' : undefined}
            </EmptyState>
          }
        >
          {(rows) => <DataTable columns={columns} phone={PHONE} rows={rows} getRowKey={(q) => q.id} caption="Quotations" isFaded={(q) => !q.bookingId && (q.status === 'rejected' || q.status === 'expired')} />}
        </AsyncContent>
      </TableCard>
    </>
  );
}
