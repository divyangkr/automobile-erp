'use client';

import { useState } from 'react';
import type { FollowUpView, TestDriveView } from '@erp/shared-types';
import { LeadFunnel } from '@/components/charts/LeadFunnel';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { dueTags } from '@/components/ui/CardTag';
import { PageHeader } from '@/components/ui/PageHeader';
import { TableCard } from '@/components/ui/TableCard';
import { TaskList, type TaskItem } from '@/components/ui/TaskList';
import { localToday } from '@/lib/dashboard/date-range';
import { getCrmSummary, listFollowUps, listTestDrives } from '@/lib/api/crm';
import { useAuth } from '@/lib/auth/AuthProvider';
import { FOLLOW_UP_CHANNEL } from '@/lib/crm/labels';
import { formatTime, plural } from '@/lib/format';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import styles from '@/components/ui/Records.module.css';
import { SeeAll } from '@/components/ui/SeeAll';
import { NewLead } from './NewLead';
import { usePhone } from '@/lib/hooks/usePhone';

/** CRM landing page: key counts, the lead pipeline, follow-ups due and upcoming test drives. */
export function CrmOverview() {
  const { can } = useAuth();
  const [creating, setCreating] = useState(false);
  const summary = useApiQuery(getCrmSummary);
  // The API decides "overdue" and "today" in India time, matching the summary counts.
  const due = useApiQuery(async (signal) => {
    const [overdue, today] = await Promise.all([listFollowUps({ when: 'overdue' }, signal), listFollowUps({ when: 'today' }, signal)]);
    return [...overdue, ...today];
  });
  const drives = useApiQuery((signal) => listTestDrives({ status: 'scheduled' }, signal));

  const phone = usePhone();
  const pipeline = (
    <Card
      title="Lead pipeline"
      tag={
        summary.state.status === 'success'
          ? plural(Object.values(summary.state.data.leadsByStatus).reduce((sum, n) => sum + n, 0), 'enquiry', 'enquiries')
          : undefined
      }
    >
      <AsyncContent state={summary.state} onRetry={summary.reload} loadingLabel="Loading pipeline…">
        {(s) => <LeadFunnel byStatus={s.leadsByStatus} />}
      </AsyncContent>
    </Card>
  );

  const testDrives = (
    <TableCard
      title="Upcoming test drives"
      count={drives.state.status === 'success' ? drives.state.data.length : undefined}
      one="test drive"
      action={<SeeAll href="/crm/test-drives" count={drives.state.status === 'success' ? drives.state.data.length : undefined} />}
    >
      <AsyncContent
        state={drives.state}
        onRetry={drives.reload}
        loadingLabel="Loading test drives…"
        isEmpty={(rows) => rows.length === 0}
        empty={<EmptyState art="road" title="No test drives scheduled" />}
      >
        {(rows) => <TaskList tagBesideTitle items={rows.map(testDriveTask)} />}
      </AsyncContent>
    </TableCard>
  );

  const followUps = (
    <Card
      title="Follow-ups due"
      tag={
        due.state.status === 'success'
          ? dueTags(due.state.data.filter((f) => f.dueOn < localToday()).length, due.state.data.filter((f) => f.dueOn === localToday()).length)
          : undefined
      }
      actions={<SeeAll href="/crm/follow-ups" count={due.state.status === 'success' ? due.state.data.length : undefined} />}
      flush
    >
      <AsyncContent
        state={due.state}
        onRetry={due.reload}
        loadingLabel="Loading follow-ups…"
        isEmpty={(rows) => rows.length === 0}
        empty={<EmptyState art="done" title="Nothing due">No follow-ups are overdue or due today.</EmptyState>}
      >
        {(rows) => <TaskList tagBesideTitle items={rows.map(followUpTask)} />}
      </AsyncContent>
    </Card>
  );

  return (
    <>
      <PageHeader
        inBar
        title="CRM"
        actions={can('leads:write') ? <Button variant="add" onClick={() => setCreating(true)}>New lead</Button> : undefined}
      />
      {creating && <NewLead onClose={() => setCreating(false)} />}
      <div className={styles.stack}>
        {phone ? (
          <>
            {followUps}
            {testDrives}
            {pipeline}
          </>
        ) : (
          <div className={styles.columns}>
            {pipeline}
            <div className={styles.sideStack}>
              {followUps}
              {testDrives}
            </div>
          </div>
        )}
      </div>
    </>
  );
}

function urgency(date: string, today: string): TaskItem['urgency'] {
  return date < today ? 'overdue' : date === today ? 'today' : 'upcoming';
}

function contactHref(row: { leadId?: string; customerId?: string }): string {
  return row.leadId ? `/crm/leads/${row.leadId}` : `/crm/customers/${row.customerId}`;
}

/** A follow-up as a task row: Call or Email straight away where the channel allows, otherwise open the record. */
function followUpTask(f: FollowUpView): TaskItem {
  const href = contactHref(f);
  const phone = f.contactPhone && (f.channel === 'call' || f.channel === 'whatsapp');
  return {
    id: f.id,
    title: f.contactName,
    href,
    context: [f.kind === 'todo' ? 'To-do' : FOLLOW_UP_CHANNEL[f.channel], f.purpose].filter(Boolean).join(' · '),
    due: f.dueOn,
    urgency: urgency(f.dueOn, localToday()),
    action: phone ? { label: 'Call', href: `tel:${f.contactPhone}` } : { label: 'Open', href },
  };
}

function testDriveTask(t: TestDriveView): TaskItem {
  const href = contactHref(t);
  return {
    id: t.id,
    title: t.contactName,
    href,
    context: `${t.vehicleLabel} · ${formatTime(t.scheduledTime)}`,
    due: t.scheduledOn,
    urgency: urgency(t.scheduledOn, localToday()),
    action: { label: 'Open', href },
  };
}
