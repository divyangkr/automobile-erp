'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import type { VehicleView } from '@erp/shared-types';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { CardTabs, useOpenTab } from '@/components/ui/CardTabs';
import { Code, DataTable, type Column } from '@/components/ui/DataTable';
import { TableCard } from '@/components/ui/TableCard';
import { listVehicles } from '@/lib/api/inventory';
import { useAuth } from '@/lib/auth/AuthProvider';
import { localToday } from '@/lib/dashboard/date-range';
import { formatShortDate } from '@/lib/format';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { STOCK_STATE } from '@/lib/inventory/labels';
import { AgeText, VEHICLE_PHONE, VehicleCell, stockParts } from './shared';
import records from '@/components/ui/Records.module.css';
import buttons from '@/components/ui/Button.module.css';
import { NewVehicle } from './NewVehicle';

const TABS = ['incoming', 'awaiting_inspection', 'inspection_failed'] as const;
type Tab = (typeof TABS)[number];

const ACTION: Record<Tab, string> = {
  incoming: 'Record arrival',
  awaiting_inspection: 'Inspect',
  inspection_failed: 'Inspect again',
};

/** The receiving queue: vehicles in transit, awaiting inspection, or that failed it. ?tab= picks the queue. */
export function ReceivingView() {
  const { can } = useAuth();
  const [creating, setCreating] = useState(false);
  const params = useSearchParams();
  const { state, reload } = useApiQuery((signal) => listVehicles({}, signal), []);
  const tabs = TABS.map((t) => ({
    key: t,
    label: STOCK_STATE[t].label,
    count: state.status === 'success' ? state.data.filter((v) => v.stockState === t).length : undefined,
  }));
  // Follows ?tab= when a shortcut (e.g. "Needs attention") changes it while the page is open.
  const [tab = 'incoming', setTab] = useOpenTab<Tab>(tabs, TABS.find((t) => t === params.get('tab')));
  const today = localToday();

  const columns: Column<VehicleView>[] = [
    { key: 'vehicle', header: 'Vehicle', render: (v) => <VehicleCell vehicle={v} /> },
    { key: 'vin', header: 'VIN', render: (v) => <Code>{v.vin}</Code> },
    tab === 'incoming'
      ? {
          key: 'expected',
          header: 'Expected',
          render: (v) =>
            v.expectedOn ? (
              <span className={records.due}>
                {v.expectedOn < today && <Badge tone="danger">Overdue</Badge>}
                {formatShortDate(v.expectedOn)}
              </span>
            ) : (
              <span className={records.muted}>Not known</span>
            ),
        }
      : { key: 'arrived', header: 'Arrived', render: (v) => (v.receivedOn ? formatShortDate(v.receivedOn) : '—') },
    ...(tab === 'incoming'
      ? [{ key: 'ref', header: 'Manufacturer ref.', render: (v: VehicleView) => (v.manufacturerRef ? <Code>{v.manufacturerRef}</Code> : '—') }]
      : [{ key: 'age', header: 'Age', align: 'right' as const, render: (v: VehicleView) => <AgeText days={v.ageDays} /> }]),
    ...(tab === 'inspection_failed'
      ? [{ key: 'issue', header: 'Issue', wrap: true, render: (v: VehicleView) => v.inspection?.notes ?? '—' }]
      : []),
    ...(can('vehicles:write')
      ? [
          {
            key: 'action',
            header: 'Action',
            align: 'right' as const,
            render: (v: VehicleView) => (
              <Link href={`/inventory/stock/${v.id}`} className={`${buttons.button} ${buttons.secondary} ${buttons.sm}`} aria-label={`${ACTION[tab]}: ${v.id}`}>
                {ACTION[tab]}
              </Link>
            ),
          },
        ]
      : []),
  ];

  return (
    <>
      {creating && <NewVehicle onClose={() => setCreating(false)} />}
      <TableCard
        page
        title="Receiving"
        count={tabs.find((t) => t.key === tab)?.count}
        one="vehicle"
        summary={
          state.status === 'success'
            ? {
                figure: String(state.data.filter((v) => TABS.some((t) => t === v.stockState)).length),
                unit: 'on the way or to check',
                parts: stockParts(state.data.filter((v) => TABS.some((t) => t === v.stockState))),
              }
            : undefined
        }
        filters={<CardTabs label="Queue" tabs={tabs} value={tab} onChange={setTab} />}
        action={can('vehicles:write') ? <Button variant="add" onClick={() => setCreating(true)}>Add incoming vehicle</Button> : undefined}
      >
        <AsyncContent
          state={state}
          onRetry={reload}
          loadingLabel="Loading vehicles…"
          isEmpty={(rows) => !rows.some((v) => v.stockState === tab)}
          empty={
            <EmptyState art={tab === 'incoming' ? 'road' : 'done'} title={`No vehicles ${STOCK_STATE[tab].label.toLowerCase()}`}>
              {tab === 'incoming' ? 'Record dispatches from the manufacturer with "Add incoming vehicle".' : undefined}
            </EmptyState>
          }
        >
          {(rows) => (
            <DataTable
              columns={columns}
              phone={{
                ...VEHICLE_PHONE,
                detail: (v) => (tab === 'inspection_failed' && v.inspection?.notes) || `${v.colour} · ${v.id}`,
                // The tab already says the status.
                value: () => <span className={records.link}>{can('vehicles:write') ? ACTION[tab] : 'Open'}</span>,
              }}
              rows={rows.filter((v) => v.stockState === tab).sort((a, b) => (a.expectedOn ?? a.receivedOn ?? '').localeCompare(b.expectedOn ?? b.receivedOn ?? ''))}
              getRowKey={(v) => v.id}
              caption={STOCK_STATE[tab].label}
            />
          )}
        </AsyncContent>
      </TableCard>
    </>
  );
}
