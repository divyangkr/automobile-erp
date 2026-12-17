'use client';

import type { BookingView, HandoverStatus } from '@erp/shared-types';
import { localToday } from '@/lib/dashboard/date-range';
import { DeliveryRoad } from '@/components/charts/DeliveryRoad';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Card } from '@/components/ui/Card';
import { CardTabs, useOpenTab } from '@/components/ui/CardTabs';
import { ColourName } from '@/components/ui/Swatch';
import { Code, DataTable, IdentityCell, type Column } from '@/components/ui/DataTable';
import { TableCard } from '@/components/ui/TableCard';
import { listBookings } from '@/lib/api/sales';
import { formatShortDate } from '@/lib/format';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { HANDOVER_STATUS } from '@/lib/sales/labels';
import { DueBadge, DueText } from '@/components/crm/shared';
import { BOOKING_PHONE, BookingCar, rupees } from './shared';
import records from '@/components/ui/Records.module.css';
import type { PhoneRow } from '@/components/ui/PhoneList';

const STAGES: { value: HandoverStatus; hint: string }[] = [
  { value: 'scheduled', hint: 'Ready, date agreed' },
  { value: 'ready', hint: 'Ready, date to agree' },
  { value: 'preparing', hint: 'Checks pending' },
  { value: 'awaiting_vehicle', hint: 'No vehicle allocated' },
  { value: 'delivered', hint: 'Completed sales' },
];

/** What still stands between a booking and its handover, from the list data. */
function pendingChecks(b: BookingView): string[] {
  if (b.handoverStatus === 'awaiting_vehicle') return ['Allocate a vehicle'];
  const pending: string[] = [];
  if (b.outstanding > 0) pending.push(`Balance ${rupees(b.outstanding)}`);
  if (!b.delivery?.pdiDone) pending.push('Inspection');
  if (!b.delivery?.documentsReady) pending.push('Documents');
  if (b.accessoriesCharges > 0 && !b.delivery?.accessoriesFitted) pending.push('Accessories');
  return pending.length > 0 ? pending : ['Vehicle to arrive in the yard'];
}

/** Delivery management: bookings grouped by handover stage. */
export function DeliveriesView() {
  const all = useApiQuery((signal) => listBookings({}, signal));
  const counts = all.state.status === 'success' ? countByStage(all.state.data) : undefined;
  const tabs = STAGES.map((s) => ({ key: s.value, label: HANDOVER_STATUS[s.value].label, count: counts ? (counts[s.value] ?? 0) : undefined }));
  const [stage = 'scheduled', setStage] = useOpenTab<HandoverStatus>(tabs);
  const rows = all.state.status === 'success' ? { status: 'success' as const, data: sortForStage(all.state.data.filter((b) => b.handoverStatus === stage), stage) } : all.state;

  const columns: Column<BookingView>[] = [
    {
      key: 'booking',
      header: 'Booking',
      render: (b) => (
        <IdentityCell icon={<BookingCar booking={b} />} primary={b.customerName} href={`/sales/bookings/${b.id}`} secondary={<Code>{b.reference}</Code>} />
      ),
    },
    {
      key: 'vehicle',
      header: 'Vehicle',
      wrap: true,
      render: (b) => (
        <div className={records.nameCell}>
          <span>
            {b.model} {b.variant} · <ColourName name={b.colour} />
          </span>
          <span className={records.secondary}>{b.vehicleId ? <Code>{b.vehicleId}</Code> : 'Not allocated'}</span>
        </div>
      ),
    },
    stage === 'delivered'
      ? { key: 'date', header: 'Delivered', render: (b) => (b.completedOn ? formatShortDate(b.completedOn) : '—') }
      : {
          key: 'date',
          header: stage === 'scheduled' ? 'Delivery date' : 'Expected',
          render: (b) => <DueBadge date={b.delivery?.scheduledOn ?? b.expectedDeliveryDate} />,
        },
    stage === 'delivered'
      ? { key: 'amount', header: 'Sale value', align: 'right', render: (b) => rupees(b.payable) }
      : {
          key: 'pending',
          header: 'Still to do',
          wrap: true,
          render: (b) =>
            b.handoverStatus === 'ready' || b.handoverStatus === 'scheduled' ? (
              <span className={records.muted}>Nothing; ready to hand over</span>
            ) : (
              pendingChecks(b).join(' · ')
            ),
        },
  ];

  const due = (b: BookingView) => b.delivery?.scheduledOn ?? b.expectedDeliveryDate;
  const phone: PhoneRow<BookingView> = {
    ...BOOKING_PHONE,
    detail: (b) => (stage === 'preparing' ? pendingChecks(b).join(' · ') : `${b.model} ${b.variant} · ${b.colour}`),
    value: (b) => (stage === 'delivered' ? formatShortDate(b.completedOn ?? due(b)) : <DueText date={due(b)} />),
    note: (b) => (stage === 'delivered' ? rupees(b.payable) : due(b) < localToday() ? formatShortDate(due(b)) : stage === 'scheduled' ? 'Agreed' : 'Expected'),
    late: (b) => stage !== 'delivered' && due(b) < localToday(),
  };

  return (
    <>
      <h1 className="visually-hidden">Deliveries</h1>
      <div className={records.stack}>
        <Card title="Delivery pipeline">
          <AsyncContent state={all.state} onRetry={all.reload} loadingLabel="Loading bookings…">
            {(list) => <DeliveryRoad bookings={list} today={localToday()} />}
          </AsyncContent>
        </Card>
        <TableCard
          title="Deliveries"
          count={counts ? (counts[stage] ?? 0) : undefined}
          one="booking"
          filters={<CardTabs label="Delivery stage" tabs={tabs} value={stage} onChange={setStage} />}
        >
          <AsyncContent
            state={rows}
            onRetry={all.reload}
            loadingLabel="Loading deliveries…"
            isEmpty={(list) => list.length === 0}
            empty={<EmptyState art="road" title={`No bookings ${stage === 'delivered' ? 'delivered yet' : 'at this stage'}`} />}
          >
            {(list) => <DataTable columns={columns} phone={phone} rows={list} getRowKey={(b) => b.id} caption="Deliveries" limit={15} key={stage} />}
          </AsyncContent>
        </TableCard>
      </div>
    </>
  );
}

function countByStage(rows: BookingView[]): Partial<Record<HandoverStatus, number>> {
  const counts: Partial<Record<HandoverStatus, number>> = {};
  for (const b of rows) counts[b.handoverStatus] = (counts[b.handoverStatus] ?? 0) + 1;
  return counts;
}

function sortForStage(rows: BookingView[], stage: HandoverStatus): BookingView[] {
  if (stage === 'delivered') return [...rows].sort((a, b) => (b.completedOn ?? '').localeCompare(a.completedOn ?? ''));
  const due = (b: BookingView) => b.delivery?.scheduledOn ?? b.expectedDeliveryDate;
  return [...rows].sort((a, b) => due(a).localeCompare(due(b)));
}
