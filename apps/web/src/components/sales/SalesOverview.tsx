'use client';

import { useState } from 'react';
import type { BookingView, CatalogueItem, SalesOverview as Overview } from '@erp/shared-types';
import { bodyOf, CarIcon } from '@/components/charts/CarIcon';
import { DeliveryRoad } from '@/components/charts/DeliveryRoad';
import { SegmentedBar } from '@/components/charts/SegmentedBar';
import { SERIES } from '@/components/charts/palette';
import { MetricCard } from '@/components/dashboard/MetricCard';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SeeAll } from '@/components/ui/SeeAll';
import { DataTable, IdentityCell, type Column } from '@/components/ui/DataTable';
import { CardTabs, useOpenTab } from '@/components/ui/CardTabs';
import { PageHeader } from '@/components/ui/PageHeader';
import { TaskList, type TaskItem } from '@/components/ui/TaskList';
import { localToday } from '@/lib/dashboard/date-range';
import { getSalesOverview, listBookings } from '@/lib/api/sales';
import { useAuth } from '@/lib/auth/AuthProvider';
import { formatInr, formatNumber } from '@/lib/format';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { rupees, useCatalogue } from './shared';
import records from '@/components/ui/Records.module.css';
import { NewQuotation } from './NewQuotation';
import { ColourList } from '@/components/ui/Swatch';
import { StockLevel } from '@/components/inventory/shared';
import type { PhoneRow } from '@/components/ui/PhoneList';
import { usePhone } from '@/lib/hooks/usePhone';

/** Allocated bookings not yet ready to hand over. */
function preparing(s: Overview): number {
  return Math.max(s.bookings.active - s.bookings.awaitingAllocation - s.bookings.readyForDelivery, 0);
}


const CATALOGUE_PHONE: PhoneRow<CatalogueItem> = {
  icon: (c) => <CarIcon body={bodyOf(c.model)} width={38} />,
  title: (c) => `${c.model} ${c.variant}`,
  detail: (c) => `${rupees(c.exShowroomPrice)} · ${c.inStock} in stock`,
  value: (c) => (c.available > 0 ? `${c.available} to book` : <StockLevel count={0} low={false} />),
  note: (c) => c.inTransit + c.awaitingInspection > 0 && `${c.inTransit + c.awaitingInspection} coming`,
};

/** Sales landing page: key figures, deliveries coming up, bookings waiting for a vehicle and stock by variant. */
export function SalesOverview() {
  const { can } = useAuth();
  const [creating, setCreating] = useState(false);
  const summary = useApiQuery(getSalesOverview);
  const road = useApiQuery((signal) => listBookings({}, signal));
  const deliveries = useApiQuery(async (signal) => {
    const [scheduled, ready] = await Promise.all([
      listBookings({ handoverStatus: 'scheduled' }, signal),
      listBookings({ handoverStatus: 'ready' }, signal),
    ]);
    return [...scheduled, ...ready];
  });
  const waiting = useApiQuery((signal) => listBookings({ handoverStatus: 'awaiting_vehicle' }, signal));
  const catalogue = useCatalogue();
  const actTabs = [
    { key: 'waiting' as const, label: 'Waiting for a vehicle', count: waiting.state.status === 'success' ? waiting.state.data.length : undefined },
    { key: 'ready' as const, label: 'Ready to deliver', count: deliveries.state.status === 'success' ? deliveries.state.data.length : undefined },
  ];
  const [tab = 'waiting', setTab] = useOpenTab<'waiting' | 'ready'>(actTabs);
  const canAllocate = can('vehicles:write');
  const canDeliver = can('bookings:write');

  const catalogueColumns: Column<CatalogueItem>[] = [
    {
      key: 'variant',
      header: 'Model',
      render: (c) => (
        <IdentityCell icon={<CarIcon body={bodyOf(c.model)} width={38} />} primary={`${c.model} ${c.variant}`} secondary={<ColourList names={c.colours} />} />
      ),
    },
    { key: 'price', header: 'Ex-showroom', align: 'right', render: (c) => rupees(c.exShowroomPrice) },
    { key: 'stock', header: 'In stock', align: 'right', render: (c) => formatNumber(c.inStock) },
    { key: 'transit', header: 'Incoming', align: 'right', render: (c) => formatNumber(c.inTransit + c.awaitingInspection) },
    { key: 'waiting', header: 'Bookings waiting', align: 'right', render: (c) => formatNumber(c.waitingBookings) },
    {
      key: 'available',
      header: 'Can book',
      align: 'right',
      render: (c) => <StockLevel count={c.available} low={false} />,
    },
  ];

  const phone = usePhone();
  const metrics = (
    <section aria-label="Key metrics" className={records.metrics}>
      <MetricCard<Overview>
        label="Open quotations"
        href="/sales/quotations?status=open"
        state={summary.state}
        value={(s) => formatNumber(s.quotations.open)}
        context={(s) => `${formatInr(s.quotations.openValue)} quoted`}
        onRetry={summary.reload}
      />
      <MetricCard<Overview>
        label="Active bookings"
        href="/sales/bookings?status=active"
        state={summary.state}
        value={(s) => formatNumber(s.bookings.active)}
        visual={(s) => (
          <SegmentedBar
            passive
            label="Active bookings"
            segments={[
              { key: 'waiting', label: 'need a vehicle', value: s.bookings.awaitingAllocation, colour: SERIES[0] },
              { key: 'preparing', label: 'preparing', value: preparing(s), colour: SERIES[1] },
              { key: 'ready', label: 'ready', value: s.bookings.readyForDelivery, colour: SERIES[2] },
            ]}
          />
        )}
        onRetry={summary.reload}
      />
      <MetricCard<Overview>
        label="Outstanding balance"
        href="/sales/bookings?status=active"
        state={summary.state}
        value={(s) => formatInr(s.outstandingBalance)}
        context={() => 'On active bookings'}
        onRetry={summary.reload}
      />
      <MetricCard<Overview>
        label="Sales this month"
        href="/sales/bookings?status=completed"
        state={summary.state}
        value={(s) => formatNumber(s.completedThisMonth)}
        context={(s) => `${formatInr(s.revenueThisMonth)} excl. GST`}
        onRetry={summary.reload}
      />
    </section>
  );

  const roadCard = (
    <Card title="Delivery pipeline">
      <AsyncContent state={road.state} onRetry={road.reload} loadingLabel="Loading bookings…">
        {(rows) => <DeliveryRoad bookings={rows} today={localToday()} />}
      </AsyncContent>
    </Card>
  );

  const tabState = (tab === 'waiting' ? waiting : deliveries).state;
  const toActOn = (
    <Card
      title="Bookings to act on"
      actions={
        <SeeAll
          href={tab === 'waiting' ? '/sales/bookings?status=confirmed' : '/sales/deliveries'}
          count={tabState.status === 'success' ? tabState.data.length : undefined}
        />
      }
      flush
    >
      <CardTabs
        label="Bookings to act on"
        tabs={actTabs}
        value={tab}
        onChange={setTab}
      />
      {tab === 'waiting' ? (
        <AsyncContent
          state={waiting.state}
          onRetry={waiting.reload}
          loadingLabel="Loading bookings…"
          isEmpty={(rows) => rows.length === 0}
          empty={<EmptyState art="done" title="Every booking has a vehicle" />}
        >
          {(rows) => (
            <TaskList
              items={rows.map((b) => bookingTask(b, b.expectedDeliveryDate, canAllocate ? 'Allocate' : 'Open'))}
            />
          )}
        </AsyncContent>
      ) : (
        <AsyncContent
          state={deliveries.state}
          onRetry={deliveries.reload}
          loadingLabel="Loading deliveries…"
          isEmpty={(rows) => rows.length === 0}
          empty={<EmptyState art="road" title="Nothing ready yet">Paid and prepared bookings show here.</EmptyState>}
        >
          {(rows) => (
            <TaskList
              items={rows.map((b) => bookingTask(b, b.delivery?.scheduledOn ?? b.expectedDeliveryDate, canDeliver ? 'Hand over' : 'Open'))}
            />
          )}
        </AsyncContent>
      )}
    </Card>
  );

  const availability = (
    <Card title="Availability by variant" flush>
      <AsyncContent
        state={catalogue.state}
        onRetry={catalogue.reload}
        loadingLabel="Loading availability…"
        isEmpty={(rows) => rows.length === 0}
        empty={<EmptyState art="garage" title="No active variants in the Inventory catalogue" />}
      >
        {(rows) => <DataTable compact columns={catalogueColumns} phone={CATALOGUE_PHONE} rows={rows} getRowKey={(c) => c.variantId} caption="Availability by variant" />}
      </AsyncContent>
    </Card>
  );

  return (
    <>
      <PageHeader
        inBar
        title="Sales"
        actions={can('bookings:write') ? <Button variant="add" onClick={() => setCreating(true)}>New quotation</Button> : undefined}
      />
      {creating && <NewQuotation onClose={() => setCreating(false)} />}
      <div className={records.stack}>
        {phone ? (
          <>
            {toActOn}
            {metrics}
            {roadCard}
            {availability}
          </>
        ) : (
          <>
            {metrics}

            {roadCard}

            {toActOn}

            {availability}
          </>
        )}
      </div>
    </>
  );
}

/** A booking as a task row, with the action that moves it on. */
function bookingTask(b: BookingView, due: string, action: string): TaskItem {
  const today = localToday();
  const href = `/sales/bookings/${b.id}`;
  return {
    id: b.id,
    title: b.customerName,
    href,
    context: `${b.reference} · ${b.model} ${b.variant} · ${b.colour}`,
    due,
    urgency: due < today ? 'overdue' : due === today ? 'today' : 'upcoming',
    action: { label: action, href },
  };
}
