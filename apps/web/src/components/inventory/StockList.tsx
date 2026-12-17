'use client';

import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import type { StockState, VehicleView } from '@erp/shared-types';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Button } from '@/components/ui/Button';
import { Code, DataTable, type Column } from '@/components/ui/DataTable';
import { TextField } from '@/components/ui/FormField';
import { TableCard } from '@/components/ui/TableCard';
import { listVehicles } from '@/lib/api/inventory';
import { useAuth } from '@/lib/auth/AuthProvider';
import { formatShortDate } from '@/lib/format';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { useDebouncedValue } from '@/lib/hooks/useDebouncedValue';
import { STOCK_STATE } from '@/lib/inventory/labels';
import { AgeText, BookingCell, StockBadge, VEHICLE_PHONE, VehicleCell, stockParts, useVariants, variantOptions } from './shared';
import records from '@/components/ui/Records.module.css';
import { ComboField } from '@/components/ui/ComboField';
import { FilterBar } from '@/components/ui/FilterBar';
import { NewVehicle } from './NewVehicle';

const STATE_OPTIONS = [
  { value: 'in_stock', label: 'In stock (not delivered)' },
  ...(Object.keys(STOCK_STATE) as StockState[]).map((value) => ({ value, label: STOCK_STATE[value].label })),
];

const COLUMNS: Column<VehicleView>[] = [
  { key: 'vehicle', header: 'Vehicle', render: (v) => <VehicleCell vehicle={v} /> },
  {
    key: 'vin',
    header: 'VIN / engine',
    render: (v) => (
      <div className={records.nameCell}>
        <Code>{v.vin}</Code>
        <span className={records.secondary}>
          <Code>{v.engineNumber}</Code>
        </span>
      </div>
    ),
  },
  { key: 'state', header: 'Status', render: (v) => <StockBadge state={v.stockState} /> },
  {
    key: 'arrival',
    header: 'Arrival',
    render: (v) =>
      v.receivedOn ? (
        formatShortDate(v.receivedOn)
      ) : (
        <span className={records.muted}>{v.expectedOn ? `Expected ${formatShortDate(v.expectedOn)}` : 'In transit'}</span>
      ),
  },
  { key: 'age', header: 'Age', align: 'right', render: (v) => <AgeText days={v.ageDays} /> },
  { key: 'booking', header: 'Booking', render: (v) => <BookingCell vehicle={v} /> },
];

/** Every vehicle record with search and filters. ?state= presets the status filter. */
export function StockList() {
  const { can } = useAuth();
  const [creating, setCreating] = useState(false);
  const params = useSearchParams();
  const variants = useVariants();

  const [search, setSearch] = useState(params.get('search') ?? '');
  const [state, setState] = useState(params.get('state') ?? 'in_stock');
  const [variantId, setVariantId] = useState(params.get('variantId') ?? '');
  const debouncedSearch = useDebouncedValue(search.trim());

  const { state: query, reload } = useApiQuery(
    async (signal) => {
      const rows = await listVehicles(
        {
          search: debouncedSearch || undefined,
          state: state && state !== 'in_stock' ? (state as StockState) : undefined,
          variantId: variantId || undefined,
        },
        signal,
      );
      return state === 'in_stock' ? rows.filter((v) => v.stockState !== 'delivered') : rows;
    },
    [debouncedSearch, state, variantId],
  );

  const filtered = Boolean(search || state !== 'in_stock' || variantId);
  const clear = () => {
    setSearch('');
    setState('in_stock');
    setVariantId('');
  };

  return (
    <>
      {creating && <NewVehicle onClose={() => setCreating(false)} />}
      <TableCard
        page
        title="Stock"
        count={query.status === 'success' ? query.data.length : undefined}
        one="vehicle"
        summary={query.status === 'success' ? { unit: 'vehicles', parts: stockParts(query.data) } : undefined}
        filters={
          <FilterBar active={filtered} onClear={clear} what="stock" usual="in_stock">
            <TextField
              label="Search"
              type="search"
              placeholder="VIN, engine number, model, colour or booking"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <ComboField label="Status" placeholder="All, including delivered" options={STATE_OPTIONS} value={state} onChange={(e) => setState(e.target.value)} />
            <ComboField
              label="Model and variant"
              placeholder="All variants"
              options={variants.state.status === 'success' ? variantOptions(variants.state.data) : []}
              value={variantId}
              onChange={(e) => setVariantId(e.target.value)}
            />
          </FilterBar>
        }
        action={can('vehicles:write') ? <Button variant="add" onClick={() => setCreating(true)}>Add incoming vehicle</Button> : undefined}
      >
        <AsyncContent
          state={query}
          onRetry={reload}
          loadingLabel="Loading vehicles…"
          isEmpty={(rows) => rows.length === 0}
          empty={
            <EmptyState onClear={filtered ? clear : undefined} art={filtered ? 'search' : 'garage'} title={filtered ? 'No vehicles match these filters' : 'No vehicles in stock'}>
              {filtered ? 'Try a different search, or clear the filters.' : can('vehicles:write') ? 'Record a dispatch from the manufacturer with "Add incoming vehicle".' : undefined}
            </EmptyState>
          }
        >
          {(rows) => <DataTable columns={COLUMNS} phone={VEHICLE_PHONE} rows={rows} getRowKey={(v) => v.id} caption="Vehicles" isFaded={(v) => v.stockState === 'delivered'} />}
        </AsyncContent>
      </TableCard>
    </>
  );
}
