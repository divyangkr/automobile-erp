'use client';

import { useState } from 'react';
import type { VariantView } from '@erp/shared-types';
import { NEUTRAL, SERIES, STATUS } from '@/components/charts/palette';
import { CarIcon } from '@/components/charts/CarIcon';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { DataTable, IdentityCell, type Column } from '@/components/ui/DataTable';
import { TextField } from '@/components/ui/FormField';
import { TableCard } from '@/components/ui/TableCard';
import { listVariants } from '@/lib/api/inventory';
import { useAuth } from '@/lib/auth/AuthProvider';
import { formatNumber, plural } from '@/lib/format';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { useDebouncedValue } from '@/lib/hooks/useDebouncedValue';
import { FUEL_TYPE, TRANSMISSION } from '@/lib/inventory/labels';
import { StockLevel, rupees } from './shared';
import { ColourList } from '@/components/ui/Swatch';
import { ComboField } from '@/components/ui/ComboField';
import { FilterBar } from '@/components/ui/FilterBar';
import { NewVariant } from './NewVariant';
import type { PhoneRow } from '@/components/ui/PhoneList';
import records from '@/components/ui/Records.module.css';

const COLUMNS: Column<VariantView>[] = [
  {
    key: 'variant',
    header: 'Model',
    render: (v) => (
      <IdentityCell
        icon={<CarIcon body={v.bodyType} colour={v.active ? undefined : NEUTRAL} width={38} />}
        primary={`${v.model} ${v.variant}`}
        href={`/inventory/catalogue/${v.id}`}
        secondary={`${v.manufacturer} · ${FUEL_TYPE[v.fuelType]} · ${TRANSMISSION[v.transmission]}`}
      />
    ),
  },
  { key: 'colours', header: 'Colours', wrap: true, render: (v) => <ColourList names={v.colours} /> },
  { key: 'price', header: 'Ex-showroom', align: 'right', render: (v) => rupees(v.exShowroomPrice) },
  {
    key: 'available',
    header: 'Available',
    align: 'right',
    render: (v) =>
      !v.active ? (
        <Badge>Inactive</Badge>
      ) : (
        <StockLevel count={v.available} low={v.lowStock} />
      ),
  },
  { key: 'reserved', header: 'Reserved', align: 'right', render: (v) => formatNumber(v.reserved) },
  { key: 'incoming', header: 'Incoming', align: 'right', render: (v) => formatNumber(v.incoming) },
  { key: 'waiting', header: 'Bookings waiting', align: 'right', render: (v) => formatNumber(v.waitingBookings) },
];

export const VARIANT_PHONE: PhoneRow<VariantView> = {
  icon: (v) => <CarIcon body={v.bodyType} colour={v.active ? undefined : NEUTRAL} width={38} />,
  title: (v) => `${v.model} ${v.variant}`,
  detail: (v) => `${FUEL_TYPE[v.fuelType]} · ${TRANSMISSION[v.transmission]}`,
  value: (v) => rupees(v.exShowroomPrice),
  note: (v) => (!v.active ? 'Inactive' : v.available === 0 ? <span className={records.owed}>None available</span> : v.lowStock ? <span className={records.owed}>{v.available} left · low</span> : `${v.available} available`),
  href: (v) => `/inventory/catalogue/${v.id}`,
};

/** The vehicle catalogue with stock by variant. */
export function CatalogueList() {
  const { can } = useAuth();
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [active, setActive] = useState('true');
  const debouncedSearch = useDebouncedValue(search.trim());
  const { state, reload } = useApiQuery(
    (signal) => listVariants({ search: debouncedSearch || undefined, active: (active || undefined) as 'true' | 'false' | undefined }, signal),
    [debouncedSearch, active],
  );
  const filtered = Boolean(search || active !== 'true');
  const clear = () => {
    setSearch('');
    setActive('true');
  };

  return (
    <>
      {creating && <NewVariant onClose={() => setCreating(false)} />}
      <TableCard
        page
        title="Catalogue"
        count={state.status === 'success' ? state.data.length : undefined}
        one="variant"
        summary={
          state.status === 'success'
            ? {
                unit: 'variants',
                aside: plural(state.data.reduce((sum, v) => sum + v.available, 0), 'car available', 'cars available'),
                parts: [
                  { label: 'Well stocked', value: state.data.filter((v) => v.active && !v.lowStock).length, colour: SERIES[0] },
                  { label: 'Low', value: state.data.filter((v) => v.active && v.lowStock && v.available > 0).length, colour: STATUS.warning },
                  { label: 'None', value: state.data.filter((v) => v.active && v.lowStock && v.available === 0).length, colour: SERIES[1] },
                  { label: 'Inactive', value: state.data.filter((v) => !v.active).length, colour: NEUTRAL },
                ],
              }
            : undefined
        }
        filters={
          <FilterBar active={filtered} onClear={clear} what="variants" usual="true">
            <TextField label="Search" type="search" placeholder="Manufacturer, model or variant" value={search} onChange={(e) => setSearch(e.target.value)} />
            <ComboField
              label="On sale"
              placeholder="Active and inactive"
              options={[
                { value: 'true', label: 'Active' },
                { value: 'false', label: 'Inactive' },
              ]}
              value={active}
              onChange={(e) => setActive(e.target.value)}
            />
          </FilterBar>
        }
        action={can('vehicles:write') ? <Button variant="add" onClick={() => setCreating(true)}>Add variant</Button> : undefined}
      >
        <AsyncContent
          state={state}
          onRetry={reload}
          loadingLabel="Loading the catalogue…"
          isEmpty={(rows) => rows.length === 0}
          empty={
            <EmptyState onClear={filtered ? clear : undefined} art={filtered ? 'search' : 'garage'} title={filtered ? 'No variants match these filters' : 'The catalogue is empty'}>
              {filtered ? 'Try a different search, or clear the filters.' : can('vehicles:write') ? 'Add the first model with "Add variant".' : undefined}
            </EmptyState>
          }
        >
          {(rows) => <DataTable columns={COLUMNS} phone={VARIANT_PHONE} rows={rows} getRowKey={(v) => v.id} caption="Catalogue" isFaded={(v) => !v.active} />}
        </AsyncContent>
      </TableCard>
    </>
  );
}
