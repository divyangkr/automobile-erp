'use client';

import { useState } from 'react';
import type { TestDriveView } from '@erp/shared-types';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CardTabs, useOpenTab } from '@/components/ui/CardTabs';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { VehicleName } from '@/components/ui/Swatch';
import { TableCard } from '@/components/ui/TableCard';
import { listTestDrives } from '@/lib/api/crm';
import { useAuth } from '@/lib/auth/AuthProvider';
import { TEST_DRIVE_STATUS } from '@/lib/crm/labels';
import { formatShortDate, formatTime, plural } from '@/lib/format';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { ContactLink, DueBadge, contactHref, executiveName, useSalesExecutives } from './shared';
import type { ActionNotice } from './useFollowUpActions';
import { useTestDriveActions } from './useTestDriveActions';
import styles from '@/components/ui/Records.module.css';
import type { PhoneRow } from '@/components/ui/PhoneList';
import { NEUTRAL, SERIES, STATUS } from '@/components/charts/palette';
import { bodyOf, CarIcon } from '@/components/charts/CarIcon';
import { localToday } from '@/lib/dashboard/date-range';
import { dayLabel, lateText, monthLabel } from '@/lib/dates';

const TABS = [
  { key: 'scheduled', label: 'Scheduled', empty: 'No test drives scheduled' },
  { key: 'completed', label: 'Completed', empty: 'No completed test drives' },
  { key: 'cancelled', label: 'Cancelled', empty: 'No cancelled test drives' },
  { key: 'all', label: 'All', empty: 'No test drives yet' },
] as const;
type Tab = (typeof TABS)[number]['key'];

const inTab = (rows: TestDriveView[], tab: Tab) => (tab === 'all' ? rows : rows.filter((t) => t.status === tab));

/** Test drives across all leads and customers. */
export function TestDrivesView() {
  const { can } = useAuth();
  const canWrite = can('leads:write');
  const executives = useSalesExecutives();
  const [notice, setNotice] = useState<ActionNotice>();
  const { state, reload } = useApiQuery((signal) => listTestDrives({}, signal), [], { keepData: true });
  const tabs = TABS.map((t) => ({ key: t.key, label: t.label, count: state.status === 'success' ? inTab(state.data, t.key).length : undefined }));
  const [tab = 'scheduled', setTab] = useOpenTab<Tab>(tabs);
  const actions = useTestDriveActions({ executives, onNotice: setNotice, onChanged: reload });

  const columns: Column<TestDriveView>[] = [
    { key: 'contact', header: 'Contact', render: (t) => <ContactLink leadId={t.leadId} customerId={t.customerId} name={t.contactName} /> },
    {
      key: 'when',
      header: 'When',
      render: (t) => (
        <div className={styles.nameCell}>
          {t.status === 'scheduled' ? <DueBadge date={t.scheduledOn} /> : <span>{formatShortDate(t.scheduledOn)}</span>}
          <span className={styles.secondary}>{formatTime(t.scheduledTime)}</span>
        </div>
      ),
    },
    { key: 'vehicle', header: 'Vehicle', wrap: true, render: (t) => <VehicleName label={t.vehicleLabel} /> },
    { key: 'exec', header: 'Sales executive', render: (t) => executiveName(executives, t.salesExecutiveId) },
    // The other filters already say the status.
    ...(tab === 'all'
      ? [{ key: 'status', header: 'Status', render: (t: TestDriveView) => <Badge tone={TEST_DRIVE_STATUS[t.status].tone}>{TEST_DRIVE_STATUS[t.status].label}</Badge> }]
      : []),
    ...(tab === 'completed' || tab === 'all'
      ? [
          {
            key: 'feedback',
            header: 'Feedback',
            wrap: true,
            render: (t: TestDriveView) =>
              t.feedback || t.rating ? (
                <div className={styles.nameCell}>
                  {t.rating && <span className={styles.primary}>{t.rating}/5</span>}
                  {t.feedback && <span className={styles.secondary}>{t.feedback}</span>}
                </div>
              ) : (
                <span className={styles.muted}>—</span>
              ),
          },
        ]
      : []),
    ...(canWrite && (tab === 'scheduled' || tab === 'all')
      ? [{ key: 'actions', header: 'Actions', align: 'right' as const, render: (t: TestDriveView) => (t.status === 'scheduled' ? actions.rowActions(t) : null) }]
      : []),
  ];

  const today = localToday();
  const late = (t: TestDriveView) => t.status === 'scheduled' && t.scheduledOn < today;
  const byDay = tab === 'scheduled';
  const phone: PhoneRow<TestDriveView> = {
    icon: (t) => <CarIcon body={bodyOf(t.vehicleLabel)} colour={late(t) ? STATUS.critical : t.status === 'completed' ? STATUS.good : undefined} width={38} />,
    title: (t) => t.contactName,
    detail: (t) => t.vehicleLabel,
    value: (t) => (byDay ? formatTime(t.scheduledTime) : <Badge tone={TEST_DRIVE_STATUS[t.status].tone}>{TEST_DRIVE_STATUS[t.status].label}</Badge>),
    note: (t) => {
      const overdue = late(t) && lateText(t.scheduledOn);
      if (overdue) return <span className={styles.late}>{overdue}</span>;
      return byDay ? executiveName(executives, t.salesExecutiveId) : `${formatShortDate(t.scheduledOn)}${t.rating ? ` · ${t.rating}/5` : ''}`;
    },
    late,
    actions: (t) => {
      const href = contactHref(t);
      return [
        canWrite && t.status === 'scheduled' && { label: 'Complete', primary: true, onSelect: () => actions.complete(t) },
        href !== undefined && { label: t.leadId ? 'Open lead' : 'Open customer', href },
        canWrite && t.status === 'scheduled' && { label: 'Cancel test drive', onSelect: () => void actions.cancel(t), danger: true },
      ];
    },
    group: (t) => (byDay ? dayLabel(t.scheduledOn) : monthLabel(t.scheduledOn)),
    groupNote: (rows) => plural(rows.length, 'test drive'),
  };

  return (
    <>
      {actions.dialogs}
      <TableCard
        page
        title="Test drives"
        count={state.status === 'success' ? state.data.length : undefined}
        one="test drive"
        summary={
          state.status === 'success'
            ? {
                figure: String(inTab(state.data, 'scheduled').length),
                unit: 'scheduled',
                aside: `${state.data.length} in all`,
                parts: [
                  { label: 'Scheduled', value: inTab(state.data, 'scheduled').length, colour: SERIES[0] },
                  { label: 'Completed', value: inTab(state.data, 'completed').length, colour: STATUS.good },
                  { label: 'Cancelled', value: inTab(state.data, 'cancelled').length, colour: NEUTRAL },
                ],
              }
            : undefined
        }
        filters={<CardTabs label="Show" tabs={tabs} value={tab} onChange={(key) => (setNotice(undefined), setTab(key))} />}
        action={canWrite ? <Button variant="add" onClick={actions.schedule}>Schedule test drive</Button> : undefined}
      >
        {notice && (
          <div className={styles.panel}>
            <Alert tone={notice.tone}>{notice.text}</Alert>
          </div>
        )}
        <AsyncContent
          state={state}
          onRetry={reload}
          loadingLabel="Loading test drives…"
          isEmpty={(rows) => inTab(rows, tab).length === 0}
          empty={<EmptyState art="road" title={TABS.find((t) => t.key === tab)!.empty} />}
        >
          {(rows) => <DataTable key={tab} columns={columns} phone={phone} rows={inTab(rows, tab)} getRowKey={(t) => t.id} caption="Test drives" limit={25} isFaded={(t) => tab === 'all' && t.status !== 'scheduled'} />}
        </AsyncContent>
      </TableCard>
    </>
  );
}
