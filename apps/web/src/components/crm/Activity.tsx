'use client';

import { useState, type ReactNode } from 'react';
import type { FollowUpView, IsoDate, SalesExecutive, TestDriveView } from '@erp/shared-types';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent } from '@/components/ui/AsyncStates';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { listFollowUps, listTestDrives } from '@/lib/api/crm';
import { useAuth } from '@/lib/auth/AuthProvider';
import { FOLLOW_UP_CHANNEL, taskTitle } from '@/lib/crm/labels';
import { daysBetween, localToday } from '@/lib/dashboard/date-range';
import { formatDate, formatShortDate, formatTime, plural } from '@/lib/format';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { DueBadge, executiveName } from './shared';
import { useFollowUpActions, type ActionNotice } from './useFollowUpActions';
import { useTestDriveActions } from './useTestDriveActions';
import records from '@/components/ui/Records.module.css';
import styles from './Activity.module.css';

/** A dated line of the story that is not a follow-up or test drive: the enquiry, a booking, a delivery. */
export interface StoryEvent {
  key: string;
  date: IsoDate;
  title: ReactNode;
  detail?: ReactNode;
  /** Order within one day: later steps of a sale have a higher rank. Calls and test drives are 1. */
  rank?: number;
}

interface Pending {
  key: string;
  date: IsoDate;
  title: string;
  detail: string;
  actions: ReactNode;
  /** For the page's "Next step". */
  step: string;
  button: string;
  complete: () => void;
}

interface UseActivityOptions {
  contact: { leadId?: string; customerId?: string };
  executives: SalesExecutive[];
  defaultAssigneeId?: string;
  onChanged?: () => void;
}

const HISTORY_LIMIT = 8;

/** Follow-ups and test drives of one lead or customer: what is still to do, what happened, and the actions on them. */
export function useActivity({ contact, executives, defaultAssigneeId, onChanged }: UseActivityOptions) {
  const { can } = useAuth();
  const [notice, setNotice] = useState<ActionNotice>();
  const { state, reload } = useApiQuery(
    async (signal) => {
      const [followUps, drives] = await Promise.all([listFollowUps(contact, signal), listTestDrives(contact, signal)]);
      return { followUps, drives };
    },
    [contact.leadId, contact.customerId],
    { keepData: true, enabled: can('leads:read') },
  );
  const shared = { contact, executives, defaultAssigneeId, onNotice: setNotice, onChanged: () => (reload(), onChanged?.()) };
  const followUps = useFollowUpActions(shared);
  const drives = useTestDriveActions(shared);

  const pending: Pending[] =
    state.status === 'success'
      ? [
          ...state.data.followUps
            .filter((f) => f.status === 'pending')
            .map((f) => ({
              key: f.id,
              date: f.dueOn,
              title: taskTitle(f),
              detail: executiveName(executives, f.assignedToId),
              actions: followUps.rowActions(f),
              step: f.kind === 'todo' ? (f.purpose ?? 'To-do') : 'Follow up',
              button: f.kind === 'todo' ? 'Complete to-do' : 'Complete follow-up',
              complete: () => followUps.complete(f),
            })),
          ...state.data.drives
            .filter((t) => t.status === 'scheduled')
            .map((t) => ({
              key: t.id,
              date: t.scheduledOn,
              title: `Test drive: ${t.vehicleLabel}`,
              detail: `${formatTime(t.scheduledTime)} · ${executiveName(executives, t.salesExecutiveId)}`,
              actions: drives.rowActions(t),
              step: 'Test drive',
              button: 'Complete test drive',
              complete: () => drives.complete(t),
            })),
        ].sort((a, b) => a.date.localeCompare(b.date))
      : [];

  return { state, reload, notice, setNotice, followUps, drives, pending, executives };
}

type Activity = ReturnType<typeof useActivity>;

/** "Next step" texts for something planned. */
export function pendingStep(p: Pending): { title: string; detail: string; late?: string } {
  const today = localToday();
  const days = daysBetween(p.date, today);
  return {
    title: days === 0 ? `${p.step} today` : days > 0 ? p.step : `${p.step} on ${formatShortDate(p.date)}`,
    detail: `${p.title} · ${p.detail}`,
    late: days > 0 ? `${plural(days, 'day')} late` : undefined,
  };
}

/** One card that reads from what is planned back to the first enquiry. */
export function ActivityCard({ activity, events = [], canSchedule }: { activity: Activity; events?: StoryEvent[]; canSchedule: boolean }) {
  const { can } = useAuth();
  const canWrite = can('leads:write');
  const [all, setAll] = useState(false);
  const { state, pending, followUps, drives } = activity;
  return (
    <Card
      title="Activity"
      flush
      actions={
        canWrite && canSchedule ? (
          <div className={records.rowActions}>
            <Button size="sm" variant="secondary" onClick={followUps.schedule}>
              Add a task
            </Button>
            <Button size="sm" variant="secondary" onClick={drives.schedule}>
              Schedule test drive
            </Button>
          </div>
        ) : undefined
      }
    >
      {activity.notice && (
        <div className={records.panel}>
          <Alert tone={activity.notice.tone}>{activity.notice.text}</Alert>
        </div>
      )}
      {followUps.dialogs}
      {drives.dialogs}
      <AsyncContent state={state} onRetry={activity.reload} loadingLabel="Loading activity…">
        {(d) => {
          const history = story(d, events, activity.executives);
          const shown = all ? history : history.slice(0, HISTORY_LIMIT);
          return (
            <>
              <h3 className={styles.heading}>Planned</h3>
              {pending.length === 0 ? (
                <p className={styles.none}>Nothing planned</p>
              ) : (
                <ul className={styles.planned} aria-label="Planned">
                  {pending.map((p) => (
                    <li key={p.key}>
                      <span className={styles.when}>
                        <DueBadge date={p.date} />
                      </span>
                      <span className={styles.text}>
                        <span className={records.primary}>{p.title}</span>
                        <span className={records.secondary}>{p.detail}</span>
                      </span>
                      {canWrite && p.actions}
                    </li>
                  ))}
                </ul>
              )}
              <h3 className={styles.heading}>History</h3>
              {history.length === 0 ? (
                <p className={styles.none}>No history yet</p>
              ) : (
                <ol className={styles.story} aria-label="History">
                  {shown.map((e) => (
                    <li key={e.key}>
                      <time dateTime={e.date}>{formatDate(e.date)}</time>
                      <span className={styles.text}>
                        <span className={records.primary}>{e.title}</span>
                        {e.detail && <span className={records.secondary}>{e.detail}</span>}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
              {history.length > HISTORY_LIMIT && (
                <button type="button" className={styles.more} aria-expanded={all} onClick={() => setAll((v) => !v)}>
                  {all ? 'Show fewer' : `Show all ${history.length}`}
                </button>
              )}
            </>
          );
        }}
      </AsyncContent>
    </Card>
  );
}

const rank = (e: StoryEvent) => e.rank ?? 1;

/** Everything that has happened, newest first. */
function story(d: { followUps: FollowUpView[]; drives: TestDriveView[] }, events: StoryEvent[], executives: SalesExecutive[]): StoryEvent[] {
  return [
    ...d.followUps
      .filter((f) => f.status !== 'pending')
      .map((f) => ({
        key: f.id,
        date: f.completedOn ?? f.dueOn,
        title: f.status === 'cancelled' ? `${f.kind === 'todo' ? 'To-do' : FOLLOW_UP_CHANNEL[f.channel]} cancelled` : taskTitle(f),
        detail: [f.status === 'cancelled' ? f.purpose : f.outcome, f.assignedToId && executiveName(executives, f.assignedToId)].filter(Boolean).join(' · '),
      })),
    ...d.drives
      .filter((t) => t.status !== 'scheduled')
      .map((t) => ({
        key: t.id,
        date: t.scheduledOn,
        title: `Test drive ${t.status === 'cancelled' ? 'cancelled' : 'done'}: ${t.vehicleLabel}`,
        detail: [t.rating && `${t.rating}/5`, t.feedback, executiveName(executives, t.salesExecutiveId)].filter(Boolean).join(' · '),
      })),
    ...events,
  ].sort((a, b) => b.date.localeCompare(a.date) || rank(b) - rank(a));
}
