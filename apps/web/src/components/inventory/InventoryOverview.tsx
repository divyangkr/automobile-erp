'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { InventorySummary, VariantView } from '@erp/shared-types';
import { ShowroomFloor } from '@/components/charts/Showroom';
import { SegmentedBar } from '@/components/charts/SegmentedBar';
import { SERIES, STATUS } from '@/components/charts/palette';
import { MetricCard } from '@/components/dashboard/MetricCard';
import { CarIcon } from '@/components/charts/CarIcon';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DataTable, IdentityCell, type Column } from '@/components/ui/DataTable';
import { PageHeader } from '@/components/ui/PageHeader';
import { getInventorySummary, listVehicles } from '@/lib/api/inventory';
import { useAuth } from '@/lib/auth/AuthProvider';
import { formatInr, formatNumber, plural } from '@/lib/format';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { AgeingGrid } from './AgeingGrid';
import records from '@/components/ui/Records.module.css';
import { NewVehicle } from './NewVehicle';
import { StockLevel } from './shared';
import { Fact } from '@/components/ui/Chips';
import { SeeAll } from '@/components/ui/SeeAll';
import { VARIANT_PHONE } from './CatalogueList';
import { usePhone } from '@/lib/hooks/usePhone';

const LOW_STOCK_COLUMNS: Column<VariantView>[] = [
  {
    key: 'variant',
    header: 'Model',
    render: (v) => (
      <IdentityCell icon={<CarIcon body={v.bodyType} width={38} />} primary={`${v.model} ${v.variant}`} href={`/inventory/catalogue/${v.id}`} secondary={v.manufacturer} />
    ),
  },
  {
    key: 'available',
    header: 'Available',
    align: 'right',
    render: (v) => <StockLevel count={v.available} low />,
  },
  { key: 'incoming', header: 'Incoming', align: 'right', render: (v) => formatNumber(v.incoming) },
  { key: 'reserved', header: 'Reserved', align: 'right', render: (v) => formatNumber(v.reserved) },
  { key: 'waiting', header: 'Bookings waiting', align: 'right', render: (v) => formatNumber(v.waitingBookings) },
];

const LOW_STOCK_PHONE: typeof VARIANT_PHONE = {
  ...VARIANT_PHONE,
  detail: (v) => `${formatNumber(v.incoming)} incoming · ${formatNumber(v.waitingBookings)} waiting`,
  value: (v) => <StockLevel count={v.available} low />,
  note: undefined,
};

/** Inventory landing page: stock counts, ageing and variants running low. */
export function InventoryOverview() {
  const { can } = useAuth();
  const [creating, setCreating] = useState(false);
  const summary = useApiQuery(getInventorySummary);
  const vehicles = useApiQuery((signal) => listVehicles({}, signal));

  const phone = usePhone();
  const metrics = (
    <section aria-label="Key metrics" className={records.metrics}>
      <MetricCard<InventorySummary>
        label="Available"
        href="/inventory/stock?state=available"
        state={summary.state}
        value={(s) => formatNumber(s.available)}
        context={(s) => `${formatInr(s.stockValue)} in yard at cost`}
        onRetry={summary.reload}
      />
      <MetricCard<InventorySummary>
        label="Reserved"
        href="/inventory/stock?state=reserved"
        state={summary.state}
        value={(s) => formatNumber(s.reserved)}
        context={(s) => `${formatNumber(s.deliveredThisMonth)} delivered this month`}
        onRetry={summary.reload}
      />
      <MetricCard<InventorySummary>
        label="Incoming"
        href="/inventory/receiving"
        state={summary.state}
        value={(s) => formatNumber(s.inTransit + s.awaitingInspection + s.inspectionFailed)}
        visual={(s) => (
          <SegmentedBar
            passive
            label="Incoming"
            segments={[
              { key: 'transit', label: 'in transit', value: s.inTransit, colour: SERIES[2] },
              { key: 'inspect', label: 'to inspect', value: s.awaitingInspection, colour: SERIES[3] },
              { key: 'failed', label: 'failed', value: s.inspectionFailed, colour: STATUS.critical },
            ]}
          />
        )}
        onRetry={summary.reload}
      />
      <MetricCard<InventorySummary>
        label="Total stock"
        href="/inventory/stock"
        state={summary.state}
        value={(s) => formatNumber(s.total)}
        visual={(s) => (
          <SegmentedBar
            passive
            label="Stock mix"
            segments={[
              { key: 'available', label: 'available', value: s.available, colour: SERIES[0] },
              { key: 'reserved', label: 'reserved', value: s.reserved, colour: SERIES[1] },
              { key: 'transit', label: 'in transit', value: s.inTransit, colour: SERIES[2] },
              { key: 'inspect', label: 'to inspect', value: s.awaitingInspection + s.inspectionFailed, colour: SERIES[3] },
            ]}
          />
        )}
        onRetry={summary.reload}
      />
    </section>
  );

  const showroom = (
    <Card title="Showroom floor" tag={vehicles.state.status === 'success' ? plural(vehicles.state.data.filter((v) => v.status !== 'sold').length, 'vehicle') : undefined}>
      <AsyncContent state={vehicles.state} onRetry={vehicles.reload} loadingLabel="Loading the showroom…">
        {(rows) => <ShowroomFloor vehicles={rows} />}
      </AsyncContent>
    </Card>
  );

  const ageing = (
    <Card title="Stock ageing">
      <AsyncContent state={summary.state} onRetry={summary.reload} loadingLabel="Loading ageing…">
        {(s) => <AgeingGrid buckets={s.ageing} alertDays={s.ageingAlertDays} />}
      </AsyncContent>
    </Card>
  );

  const receiving = (
    <Card
      title="Receiving"
      tag={
        summary.state.status === 'success'
          ? [
              plural(summary.state.data.inTransit + summary.state.data.awaitingInspection + summary.state.data.inspectionFailed, 'vehicle'),
              summary.state.data.inspectionFailed > 0 && { label: `${formatNumber(summary.state.data.inspectionFailed)} failed`, tone: 'danger' },
            ]
          : undefined
      }
      actions={
        <SeeAll
          href="/inventory/receiving"
          count={summary.state.status === 'success' ? summary.state.data.inTransit + summary.state.data.awaitingInspection + summary.state.data.inspectionFailed : undefined}
        />
      }
      flush
    >
      <AsyncContent state={summary.state} onRetry={summary.reload} loadingLabel="Loading receiving…">
        {(s) => (
          <ul className={`${records.list} ${records.listFill}`}>
            <ReceivingLine label="In transit" count={s.inTransit} href="/inventory/receiving?tab=incoming" />
            <ReceivingLine label="Awaiting inspection" count={s.awaitingInspection} href="/inventory/receiving?tab=awaiting_inspection" />
            <ReceivingLine label="Inspection failed" count={s.inspectionFailed} href="/inventory/receiving?tab=inspection_failed" danger />
          </ul>
        )}
      </AsyncContent>
    </Card>
  );

  const lowStock = (
    <Card
      title="Low stock"
      tag={
        summary.state.status === 'success' && summary.state.data.lowStock.length > 0
          ? { label: plural(summary.state.data.lowStock.length, 'variant'), tone: 'warning' }
          : undefined
      }
      actions={<SeeAll href="/inventory/catalogue" />}
      flush
    >
      <AsyncContent
        state={summary.state}
        onRetry={summary.reload}
        loadingLabel="Loading low stock…"
        isEmpty={(s) => s.lowStock.length === 0}
        empty={<EmptyState art="done" title="No variant is low on stock" />}
      >
        {(s) => <DataTable compact columns={LOW_STOCK_COLUMNS} phone={LOW_STOCK_PHONE} rows={s.lowStock} getRowKey={(v) => v.id} caption="Low stock" />}
      </AsyncContent>
    </Card>
  );

  return (
    <>
      <PageHeader
        inBar
        title="Inventory"
        actions={can('vehicles:write') ? <Button variant="add" onClick={() => setCreating(true)}>Add incoming vehicle</Button> : undefined}
      />
      {creating && <NewVehicle onClose={() => setCreating(false)} />}
      <div className={records.stack}>
        {phone ? (
          <>
            {receiving}
            {lowStock}
            {metrics}
            {showroom}
            {ageing}
          </>
        ) : (
          <>
            {metrics}

            {showroom}

            <div className={records.columnsWide}>
              {ageing}
              {receiving}
            </div>

            {lowStock}
          </>
        )}
      </div>
    </>
  );
}

function ReceivingLine({ label, count, href, danger = false }: { label: string; count: number; href: string; danger?: boolean }) {
  return (
    <li className={records.listItem}>
      <Link href={href} className={records.primary}>
        {label}
      </Link>
      {count > 0 ? <Fact tone={danger ? 'danger' : undefined}>{formatNumber(count)}</Fact> : <span className={records.muted}>None</span>}
    </li>
  );
}
