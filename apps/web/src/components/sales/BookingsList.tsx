'use client';

import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import type { BookingStatus, BookingView, HandoverStatus } from '@erp/shared-types';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Code, DataTable, IdentityCell, type Column } from '@/components/ui/DataTable';
import { TextField } from '@/components/ui/FormField';
import { TableCard } from '@/components/ui/TableCard';
import { staffFilterOptions, useSalesExecutives } from '@/components/crm/shared';
import { listBookings } from '@/lib/api/sales';
import { formatInr, formatShortDate } from '@/lib/format';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { useDebouncedValue } from '@/lib/hooks/useDebouncedValue';
import { BOOKING_STATUS, HANDOVER_STATUS, labelOptions } from '@/lib/sales/labels';
import { Balance, BOOKING_PHONE, BookingCar, BookingStatusCell, rupees } from './shared';
import records from '@/components/ui/Records.module.css';
import { ColourName } from '@/components/ui/Swatch';
import { ComboField } from '@/components/ui/ComboField';
import { FilterBar } from '@/components/ui/FilterBar';
import type { PhoneRow } from '@/components/ui/PhoneList';
import type { Summary } from '@/components/ui/SummaryCard';
import { SERIES } from '@/components/charts/palette';

const STATUS_FILTERS = [{ value: 'active', label: 'Active (confirmed or allocated)' }, ...labelOptions(BOOKING_STATUS)];
const BALANCE_FILTERS = [
  { value: 'due', label: 'Balance outstanding' },
  { value: 'paid', label: 'Fully paid' },
];

const PHONE: PhoneRow<BookingView> = { ...BOOKING_PHONE, detail: (b) => `${b.model} ${b.variant}` };

function summarise(rows: BookingView[]): Summary {
  const active = rows.filter((b) => b.status === 'confirmed' || b.status === 'allocated');
  const waiting = active.filter((b) => b.handoverStatus === 'awaiting_vehicle').length;
  const ready = active.filter((b) => b.handoverStatus === 'ready' || b.handoverStatus === 'scheduled').length;
  return {
    figure: String(active.length),
    unit: 'active',
    aside: `${formatInr(active.reduce((sum, b) => sum + b.outstanding, 0))} to collect`,
    parts: [
      { label: 'Need a vehicle', value: waiting, colour: SERIES[0] },
      { label: 'Preparing', value: active.length - waiting - ready, colour: SERIES[1] },
      { label: 'Ready', value: ready, colour: SERIES[2] },
    ],
  };
}

/** Bookings with search and filters. ?status= presets the status filter. */
export function BookingsList() {
  const params = useSearchParams();
  const executives = useSalesExecutives();
  const [search, setSearch] = useState(params.get('search') ?? '');
  const [status, setStatus] = useState(params.get('status') ?? '');
  const [handover, setHandover] = useState('');
  const [executiveId, setExecutiveId] = useState('');
  const [balance, setBalance] = useState('');
  const debouncedSearch = useDebouncedValue(search.trim());

  const { state, reload } = useApiQuery(
    async (signal) => {
      const rows = await listBookings(
        {
          search: debouncedSearch || undefined,
          status: status && status !== 'active' ? (status as BookingStatus) : undefined,
          handoverStatus: (handover as HandoverStatus) || undefined,
        },
        signal,
      );
      return rows.filter(
        (b) =>
          (status !== 'active' || b.status === 'confirmed' || b.status === 'allocated') &&
          (!executiveId || b.salesExecutiveId === executiveId) &&
          (!balance || (balance === 'due') === b.outstanding > 0),
      );
    },
    [debouncedSearch, status, handover, executiveId, balance],
  );

  const filtered = Boolean(search || status || handover || executiveId || balance);
  const clear = () => {
    setSearch('');
    setStatus('');
    setHandover('');
    setExecutiveId('');
    setBalance('');
  };

  const columns: Column<BookingView>[] = [
    {
      key: 'customer',
      header: 'Customer',
      render: (b) => (
        <IdentityCell
          icon={<BookingCar booking={b} />}
          primary={b.customerName}
          href={`/sales/bookings/${b.id}`}
          secondary={
            <>
              <Code>{b.reference}</Code> · {formatShortDate(b.bookingDate)}
            </>
          }
        />
      ),
    },
    {
      key: 'vehicle',
      header: 'Vehicle',
      wrap: true,
      render: (b) => (
        <div className={records.nameCell}>
          <span>
            {b.model} {b.variant}
          </span>
          <span className={records.secondary}>
            <ColourName name={b.colour} /> · {b.vehicleId ? <Code>{b.vehicleId}</Code> : 'no vehicle yet'}
          </span>
        </div>
      ),
    },
    { key: 'payable', header: 'Payable', align: 'right', render: (b) => rupees(b.payable) },
    {
      key: 'outstanding',
      header: 'Outstanding',
      align: 'right',
      render: (b) =>
        b.status === 'cancelled' ? (
          <span className={records.muted}>—</span>
        ) : (
          <Balance amount={b.outstanding} />
        ),
    },
    { key: 'delivery', header: 'Delivery', render: (b) => formatShortDate(b.completedOn ?? b.delivery?.scheduledOn ?? b.expectedDeliveryDate) },
    { key: 'status', header: 'Status', render: (b) => <BookingStatusCell booking={b} /> },
  ];

  return (
    <>
      <TableCard
        page
        title="Bookings"
        count={state.status === 'success' ? state.data.length : undefined}
        one="booking"
        summary={state.status === 'success' ? summarise(state.data) : undefined}
        filters={
          <FilterBar active={filtered} onClear={clear} what="bookings">
            <TextField
              label="Search"
              type="search"
              placeholder="Reference, customer, phone, model or VIN"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <ComboField label="Status" placeholder="All statuses" options={STATUS_FILTERS} value={status} onChange={(e) => setStatus(e.target.value)} />
            <ComboField
              label="Delivery"
              placeholder="Any stage"
              options={labelOptions(HANDOVER_STATUS)}
              value={handover}
              onChange={(e) => setHandover(e.target.value)}
            />
            <ComboField label="Payment" placeholder="Any balance" options={BALANCE_FILTERS} value={balance} onChange={(e) => setBalance(e.target.value)} />
            <ComboField
              label="Sales executive"
              placeholder="All executives"
              options={staffFilterOptions(executives)}
              value={executiveId}
              onChange={(e) => setExecutiveId(e.target.value)}
            />
          </FilterBar>
        }
      >
        <AsyncContent
          state={state}
          onRetry={reload}
          loadingLabel="Loading bookings…"
          isEmpty={(rows) => rows.length === 0}
          empty={
            <EmptyState onClear={filtered ? clear : undefined} art={filtered ? 'search' : 'road'} title={filtered ? 'No bookings match these filters' : 'No bookings yet'}>
              {filtered ? 'Try a different search, or clear the filters.' : 'Bookings are created by converting an accepted quotation.'}
            </EmptyState>
          }
        >
          {(rows) => <DataTable columns={columns} phone={PHONE} rows={rows} getRowKey={(b) => b.id} caption="Bookings" isFaded={(b) => b.status === 'cancelled'} />}
        </AsyncContent>
      </TableCard>
    </>
  );
}
