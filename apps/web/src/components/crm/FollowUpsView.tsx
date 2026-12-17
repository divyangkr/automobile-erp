'use client';

import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import type { FollowUpView } from '@erp/shared-types';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CardTabs, useOpenTab } from '@/components/ui/CardTabs';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { TableCard } from '@/components/ui/TableCard';
import { listFollowUps, type FollowUpFilters } from '@/lib/api/crm';
import { useAuth } from '@/lib/auth/AuthProvider';
import { FOLLOW_UP_CHANNEL, FOLLOW_UP_STATUS } from '@/lib/crm/labels';
import { formatShortDate, plural } from '@/lib/format';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { ContactLink, DueBadge, DueText, contactHref, executiveName, useSalesExecutives } from './shared';
import { useFollowUpActions, type ActionNotice } from './useFollowUpActions';
import styles from '@/components/ui/Records.module.css';
import type { PhoneRow } from '@/components/ui/PhoneList';
import { NEUTRAL, STATUS } from '@/components/charts/palette';
import { ChannelName, ChannelTile } from '@/components/ui/TableIcons';
import { localToday } from '@/lib/dashboard/date-range';
import { dayLabel, monthLabel } from '@/lib/dates';

const TABS = [
  { key: 'overdue', label: 'Overdue', filters: { when: 'overdue' }, empty: 'No overdue follow-ups' },
  { key: 'today', label: 'Due today', filters: { when: 'today' }, empty: 'Nothing due today' },
  { key: 'upcoming', label: 'Upcoming', filters: { when: 'upcoming' }, empty: 'No upcoming follow-ups' },
  { key: 'completed', label: 'Completed', filters: { status: 'completed' }, empty: 'No completed follow-ups' },
  { key: 'all', label: 'All', filters: {}, empty: 'No follow-ups yet' },
] as const satisfies { key: string; label: string; filters: FollowUpFilters; empty: string }[];
type Tab = (typeof TABS)[number]['key'];

/** Follow-ups across all leads and customers, by due state. ?tab= picks the filter. */
export function FollowUpsView() {
  const { can } = useAuth();
  const canWrite = can('leads:write');
  const executives = useSalesExecutives();
  const requested = useSearchParams().get('tab');
  const [notice, setNotice] = useState<ActionNotice>();
  // The API decides what is overdue, due today or upcoming; every list is loaded so each filter can show its count.
  const { state, reload } = useApiQuery(
    async (signal) => {
      const lists = await Promise.all(TABS.map((t) => listFollowUps(t.filters, signal)));
      return Object.fromEntries(TABS.map((t, i) => [t.key, lists[i]])) as Record<Tab, FollowUpView[]>;
    },
    [],
    { keepData: true },
  );
  const tabs = TABS.map((t) => ({ key: t.key, label: t.label, count: state.status === 'success' ? state.data[t.key].length : undefined }));
  const [tab = 'overdue', setTab] = useOpenTab<Tab>(tabs, TABS.find((t) => t.key === requested)?.key);
  const actions = useFollowUpActions({ executives, onNotice: setNotice, onChanged: reload });

  const columns: Column<FollowUpView>[] = [
    {
      key: 'contact',
      header: 'Contact',
      render: (f) => <ContactLink leadId={f.leadId} customerId={f.customerId} name={f.contactName} detail={f.contactPhone} />,
    },
    {
      key: 'due',
      header: 'Due',
      render: (f) => (f.status === 'pending' ? <DueBadge date={f.dueOn} /> : formatShortDate(f.dueOn)),
    },
    {
      key: 'about',
      header: 'Details',
      wrap: true,
      render: (f) => (
        <div className={styles.nameCell}>
          <ChannelName channel={f.channel}>
            {f.kind === 'todo' ? `To-do · ${f.purpose ?? ''}` : `${FOLLOW_UP_CHANNEL[f.channel]}${f.purpose ? ` · ${f.purpose}` : ''}`}
          </ChannelName>
          {f.outcome && (
            <span className={styles.secondary}>
              {f.kind === 'todo' ? 'Note' : 'Outcome'}{f.completedOn ? ` (${formatShortDate(f.completedOn)})` : ''}: {f.outcome}
            </span>
          )}
        </div>
      ),
    },
    { key: 'assigned', header: 'Assigned to', render: (f) => executiveName(executives, f.assignedToId) },
    // The other filters already say the status.
    ...(tab === 'all'
      ? [{ key: 'status', header: 'Status', render: (f: FollowUpView) => <Badge tone={FOLLOW_UP_STATUS[f.status].tone}>{FOLLOW_UP_STATUS[f.status].label}</Badge> }]
      : []),
    ...(canWrite && tab !== 'completed'
      ? [{ key: 'actions', header: 'Actions', align: 'right' as const, render: (f: FollowUpView) => (f.status === 'pending' ? actions.rowMenu(f) : null) }]
      : []),
  ];

  const today = localToday();
  const late = (f: FollowUpView) => f.status === 'pending' && f.dueOn < today;
  // Open work by day; what is done by month, with the day on each row.
  const byDay = tab !== 'completed' && tab !== 'all';
  const phone: PhoneRow<FollowUpView> = {
    icon: (f) => <ChannelTile channel={f.channel} late={late(f)} />,
    title: (f) => f.contactName,
    detail: (f) => f.outcome ?? (f.kind === 'todo' ? `To-do: ${f.purpose ?? ''}` : (f.purpose ?? FOLLOW_UP_CHANNEL[f.channel])),
    value: (f) => (f.status === 'pending' ? <DueText date={f.dueOn} /> : <Badge tone={FOLLOW_UP_STATUS[f.status].tone}>{FOLLOW_UP_STATUS[f.status].label}</Badge>),
    // The date, unless the row or its heading says it already.
    note: (f) => (byDay || (f.status === 'pending' && f.dueOn > today) ? executiveName(executives, f.assignedToId) : formatShortDate(f.dueOn)),
    late,
    actions: (f) => {
      const href = contactHref(f);
      return [
        canWrite && f.status === 'pending' && { label: 'Complete', primary: true, onSelect: () => actions.complete(f) },
        href !== undefined && { label: f.leadId ? 'Open lead' : 'Open customer', href },
        canWrite && f.status === 'pending' && { label: f.kind === 'todo' ? 'Cancel to-do' : 'Cancel follow-up', onSelect: () => void actions.cancel(f), danger: true },
      ];
    },
    group: (f) => (byDay ? dayLabel(f.dueOn) : monthLabel(f.dueOn)),
    groupNote: (rows) => plural(rows.length, 'task'),
  };

  return (
    <>
      {actions.dialogs}
      <TableCard
        page
        title="Follow-ups"
        count={state.status === 'success' ? state.data.overdue.length + state.data.today.length + state.data.upcoming.length : undefined}
        one="open follow-up"
        summary={
          state.status === 'success'
            ? {
                unit: 'open',
                aside: state.data.overdue.length > 0 && <span className={styles.late}>{state.data.overdue.length} overdue</span>,
                parts: [
                  { label: 'Overdue', value: state.data.overdue.length, colour: STATUS.critical },
                  { label: 'Today', value: state.data.today.length, colour: STATUS.warning },
                  { label: 'Later', value: state.data.upcoming.length, colour: NEUTRAL },
                ],
              }
            : undefined
        }
        filters={<CardTabs label="Show" tabs={tabs} value={tab} onChange={(key) => (setNotice(undefined), setTab(key))} />}
        action={canWrite ? <Button variant="add" onClick={actions.schedule}>Add a task</Button> : undefined}
      >
        {notice && (
          <div className={styles.panel}>
            <Alert tone={notice.tone}>{notice.text}</Alert>
          </div>
        )}
        <AsyncContent
          state={state}
          onRetry={reload}
          loadingLabel="Loading follow-ups…"
          isEmpty={(d) => d[tab].length === 0}
          empty={<EmptyState art="done" title={TABS.find((t) => t.key === tab)!.empty} />}
        >
          {(d) => <DataTable key={tab} columns={columns} phone={phone} rows={d[tab]} getRowKey={(f) => f.id} caption="Follow-ups" limit={25} isFaded={(f) => tab === 'all' && f.status !== 'pending'} />}
        </AsyncContent>
      </TableCard>
    </>
  );
}
