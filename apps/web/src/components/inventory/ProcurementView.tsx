'use client';

import { useState } from 'react';
import type { PurchaseOrderStatus, PurchaseOrderView, PurchasePlanRow } from '@erp/shared-types';
import { bodyOf, CarIcon } from '@/components/charts/CarIcon';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { DataTable, IdentityCell, type Column } from '@/components/ui/DataTable';
import { ComboField } from '@/components/ui/ComboField';
import { FilterBar } from '@/components/ui/FilterBar';
import { TextField } from '@/components/ui/FormField';
import { TableCard } from '@/components/ui/TableCard';
import { getPurchasePlan, listPurchaseOrders } from '@/lib/api/inventory';
import { useAuth } from '@/lib/auth/AuthProvider';
import { NEUTRAL, SERIES, STATUS } from '@/components/charts/palette';
import { rupees } from '@/components/sales/shared';
import type { PhoneRow } from '@/components/ui/PhoneList';
import type { Summary } from '@/components/ui/SummaryCard';
import { ColourName } from '@/components/ui/Swatch';
import { daysBetween, localToday } from '@/lib/dashboard/date-range';
import { formatInr, formatShortDate, plural } from '@/lib/format';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { useDebouncedValue } from '@/lib/hooks/useDebouncedValue';
import { ORDER_PROGRESS } from '@/lib/inventory/labels';
import { NewPurchaseOrder } from './NewPurchaseOrder';
import type { DraftLine } from './PurchaseOrderForm';
import records from '@/components/ui/Records.module.css';
import sales from '@/components/sales/Sales.module.css';

const STATUS_OPTIONS: { value: PurchaseOrderStatus; label: string }[] = [
  { value: 'draft', label: 'Draft (planned)' },
  { value: 'placed', label: 'Placed' },
  { value: 'cancelled', label: 'Cancelled' },
];

export function OrderBadge({ order }: { order: Pick<PurchaseOrderView, 'progress'> }) {
  const { label, tone } = ORDER_PROGRESS[order.progress];
  return <Badge tone={tone}>{label}</Badge>;
}

/** "3 of 5 received · 1 in transit" */
export function progressText(o: Pick<PurchaseOrderView, 'ordered' | 'received' | 'inTransit' | 'allocated'>): string {
  const parts = [`${o.received} of ${o.ordered} received`];
  if (o.inTransit) parts.push(`${o.inTransit} in transit`);
  const waiting = o.allocated - o.received - o.inTransit;
  if (waiting > 0) parts.push(`${waiting} allocated`);
  return parts.join(' · ');
}

/** Days past the expected date while vehicles are still to arrive; 0 otherwise. */
export function orderDaysLate(o: Pick<PurchaseOrderView, 'status' | 'progress' | 'expectedDeliveryDate'>, today = localToday()): number {
  if (o.status !== 'placed' || o.progress === 'received' || !o.expectedDeliveryDate) return 0;
  return Math.max(daysBetween(o.expectedDeliveryDate, today), 0);
}

/** The ordered car, as on bookings: red when late, green once received, grey for drafts and cancelled orders. */
export function OrderCar({ order: o, width = 38 }: { order: PurchaseOrderView; width?: number }) {
  const colour =
    o.status !== 'placed' ? NEUTRAL : orderDaysLate(o) > 0 ? STATUS.critical : o.progress === 'received' ? STATUS.good : SERIES[0];
  return <CarIcon body={bodyOf(o.lines[0]?.model ?? '')} colour={colour} width={width} />;
}

/** The order's status, with a short red line under it when the vehicles are overdue. */
function OrderStatusCell({ order: o }: { order: PurchaseOrderView }) {
  const late = orderDaysLate(o);
  return (
    <span className={sales.status}>
      <OrderBadge order={o} />
      {late > 0 && <span className={sales.late}>{plural(late, 'day')} late</span>}
    </span>
  );
}

function firstLine(o: PurchaseOrderView): string {
  const l = o.lines[0];
  return l ? `${l.quantity} × ${l.model} ${l.variant}` : '—';
}

const ORDER_COLUMNS: Column<PurchaseOrderView>[] = [
  {
    key: 'order',
    header: 'Order',
    render: (o) => (
      <IdentityCell
        icon={<OrderCar order={o} />}
        primary={o.reference}
        href={`/inventory/procurement/${o.id}`}
        secondary={`${o.manufacturer} · ${o.orderDate ? formatShortDate(o.orderDate) : 'not placed'}`}
      />
    ),
  },
  {
    key: 'vehicles',
    header: 'Vehicles',
    render: (o) => (
      <div className={records.nameCell}>
        <span>{firstLine(o)}</span>
        <span className={records.secondary}>
          {o.lines[0] && <ColourName name={o.lines[0].colour} />}
          {o.lines.length > 1 && ` · +${o.lines.length - 1} more`}
        </span>
      </div>
    ),
  },
  {
    key: 'received',
    header: 'Received',
    render: (o) =>
      o.status === 'placed' ? (
        <div className={records.nameCell}>
          <span>
            {o.received} of {o.ordered}
          </span>
          <span className={records.secondary}>{pipeline(o) || 'all here'}</span>
        </div>
      ) : (
        <span className={records.muted}>{plural(o.ordered, 'vehicle')}</span>
      ),
  },
  { key: 'due', header: 'Expected', render: (o) => (o.expectedDeliveryDate ? formatShortDate(o.expectedDeliveryDate) : <span className={records.muted}>—</span>) },
  { key: 'value', header: 'Value', align: 'right', render: (o) => (o.orderValue ? rupees(o.orderValue) : <span className={records.muted}>—</span>) },
  { key: 'status', header: 'Status', render: (o) => <OrderStatusCell order={o} /> },
];

/** "2 in transit · 1 allocated": what is still on its way. */
function pipeline(o: Pick<PurchaseOrderView, 'ordered' | 'received' | 'inTransit' | 'allocated'>): string {
  const parts: string[] = [];
  if (o.inTransit) parts.push(`${o.inTransit} in transit`);
  const waiting = o.allocated - o.received - o.inTransit;
  if (waiting > 0) parts.push(`${waiting} allocated`);
  const unallocated = o.ordered - o.allocated;
  if (unallocated > 0) parts.push(`${unallocated} to allocate`);
  return parts.join(' · ');
}

const ORDER_PHONE: PhoneRow<PurchaseOrderView> = {
  icon: (o) => <OrderCar order={o} />,
  title: (o) => o.reference,
  detail: (o) => `${firstLine(o)}${o.lines.length > 1 ? ` +${o.lines.length - 1} more` : ''}`,
  value: (o) => <OrderBadge order={o} />,
  note: (o) => {
    const late = orderDaysLate(o);
    if (late > 0) return <span className={sales.late}>{plural(late, 'day')} late</span>;
    if (o.status === 'placed') return `${o.received} of ${o.ordered} received`;
    return o.expectedDeliveryDate ? `Expected ${formatShortDate(o.expectedDeliveryDate)}` : undefined;
  },
  late: (o) => orderDaysLate(o) > 0,
  href: (o) => `/inventory/procurement/${o.id}`,
};

/** Phones: open orders and where their vehicles are. */
function summarise(rows: PurchaseOrderView[]): Summary {
  const open = rows.filter((o) => o.status === 'placed' && o.progress !== 'received');
  const sum = (pick: (o: PurchaseOrderView) => number) => open.reduce((total, o) => total + pick(o), 0);
  return {
    figure: String(open.length),
    unit: 'open',
    aside: `${formatInr(sum((o) => o.orderValue))} on order`,
    parts: [
      { label: 'To allocate', value: sum((o) => o.ordered - o.allocated), colour: NEUTRAL },
      { label: 'Allocated', value: sum((o) => o.allocated - o.received - o.inTransit), colour: SERIES[0] },
      { label: 'In transit', value: sum((o) => o.inTransit), colour: SERIES[1] },
    ],
  };
}

/**
 * Procurement: what to order (suggestions from stock and waiting bookings), then the purchase orders to the
 * manufacturer. Sales roles can look; only Inventory changes anything.
 */
export function ProcurementView() {
  const { can } = useAuth();
  const canWrite = can('vehicles:write');
  const [creating, setCreating] = useState<DraftLine[] | false>(false);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const debounced = useDebouncedValue(search.trim());
  const plan = useApiQuery((signal) => getPurchasePlan(signal), []);
  const { state, reload } = useApiQuery(
    (signal) => listPurchaseOrders({ search: debounced || undefined, status: (status || undefined) as PurchaseOrderStatus | undefined }, signal),
    [debounced, status],
  );
  const filtered = Boolean(search || status);
  const clear = () => {
    setSearch('');
    setStatus('');
  };

  const planColumns: Column<PurchasePlanRow>[] = [
    {
      key: 'variant',
      header: 'Model and variant',
      render: (r) => <IdentityCell icon={<CarIcon body={bodyOf(r.model)} width={38} />} primary={`${r.model} ${r.variant}`} href={`/inventory/catalogue/${r.variantId}`} />,
    },
    { key: 'available', header: 'Available', align: 'right', render: (r) => r.available },
    { key: 'incoming', header: 'Incoming', align: 'right', render: (r) => r.incoming },
    { key: 'onOrder', header: 'On order', align: 'right', render: (r) => r.onOrder },
    { key: 'waiting', header: 'Waiting bookings', align: 'right', render: (r) => r.waitingBookings },
    { key: 'suggested', header: 'Suggested', align: 'right', render: (r) => <strong>{r.suggested}</strong> },
    ...(canWrite
      ? [
          {
            key: 'action',
            header: 'Action',
            align: 'right' as const,
            render: (r: PurchasePlanRow) => (
              <Button size="sm" variant="secondary" onClick={() => setCreating([{ variantId: r.variantId, quantity: r.suggested }])} aria-label={`Plan an order: ${r.model} ${r.variant}`}>
                Plan order
              </Button>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className={records.stack}>
      {creating && <NewPurchaseOrder start={creating} onClose={() => setCreating(false)} />}
      <TableCard
        page
        title="Purchase planning"
        count={plan.state.status === 'success' ? plan.state.data.filter((r) => r.suggested > 0).length : undefined}
        one="variant to order"
        many="variants to order"
        action={
          canWrite && plan.state.status === 'success' && plan.state.data.some((r) => r.suggested > 0) ? (
            <Button onClick={() => plan.state.status === 'success' && setCreating(plan.state.data.filter((r) => r.suggested > 0).map((r) => ({ variantId: r.variantId, quantity: r.suggested })))}>
              Plan all suggested
            </Button>
          ) : undefined
        }
      >
        <AsyncContent
          state={plan.state}
          onRetry={plan.reload}
          loadingLabel="Working out what to order…"
          isEmpty={(rows) => !rows.some((r) => r.suggested > 0)}
          empty={<EmptyState art="done" title="Stock covers demand">Every variant has its target stock, counting incoming and ordered vehicles.</EmptyState>}
        >
          {(rows) => (
            <>
              <p className={records.muted}>
                Waiting bookings plus {plural(rows[0]?.targetStock ?? 0, 'car')} of each variant, less what is available, incoming or on order.
              </p>
              <DataTable
                columns={planColumns}
                phone={{
                  icon: (r) => <CarIcon body={bodyOf(r.model)} width={38} />,
                  title: (r) => `${r.model} ${r.variant}`,
                  detail: (r) => `${r.available} available · ${r.incoming + r.onOrder} coming · ${r.waitingBookings} waiting`,
                  value: (r) => <strong>Order {r.suggested}</strong>,
                  actions: (r) => [canWrite && { label: 'Plan order', onSelect: () => setCreating([{ variantId: r.variantId, quantity: r.suggested }]), primary: true }],
                }}
                rows={rows.filter((r) => r.suggested > 0)}
                getRowKey={(r) => r.variantId}
                caption="Suggested orders"
              />
            </>
          )}
        </AsyncContent>
      </TableCard>

      <TableCard
        title="Purchase orders"
        count={state.status === 'success' ? state.data.length : undefined}
        one="order"
        summary={state.status === 'success' ? summarise(state.data) : {}}
        filters={
          <FilterBar active={filtered} onClear={clear} what="orders">
            <TextField label="Search" type="search" placeholder="Reference, model, colour or VIN" value={search} onChange={(e) => setSearch(e.target.value)} />
            <ComboField label="Status" placeholder="All orders" options={STATUS_OPTIONS} value={status} onChange={(e) => setStatus(e.target.value)} />
          </FilterBar>
        }
        action={canWrite ? <Button variant="add" onClick={() => setCreating([])}>New order</Button> : undefined}
      >
        <AsyncContent
          state={state}
          onRetry={reload}
          loadingLabel="Loading purchase orders…"
          isEmpty={(rows) => rows.length === 0}
          empty={
            <EmptyState onClear={filtered ? clear : undefined} art={filtered ? 'search' : 'road'} title={filtered ? 'No orders match these filters' : 'No purchase orders yet'}>
              {filtered ? 'Try a different search, or clear the filters.' : canWrite ? 'Start one with "New order" or from the suggestions.' : undefined}
            </EmptyState>
          }
        >
          {(rows) => (
            <DataTable
              columns={ORDER_COLUMNS}
              phone={ORDER_PHONE}
              rows={rows}
              getRowKey={(o) => o.id}
              caption="Purchase orders"
              isFaded={(o) => o.status === 'cancelled' || o.progress === 'received'}
            />
          )}
        </AsyncContent>
      </TableCard>
    </div>
  );
}
