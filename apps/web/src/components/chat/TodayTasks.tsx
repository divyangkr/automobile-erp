'use client';

import type { PendingTask, PendingTaskType } from '@erp/shared-types';
import { getPendingTasks } from '@/lib/api/dashboard';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { plural } from '@/lib/format';
import styles from './ChatLauncher.module.css';

/** Most shown at once; the Dashboard lists the rest. */
const SHOWN = 4;

/** The chat tab that does each kind of task, and what to ask its assistant. */
const ASK: Record<PendingTaskType, { tab: 'sales' | 'finance'; prompt: (t: PendingTask) => string }> = {
  lead_follow_up: { tab: 'sales', prompt: (t) => `${t.title} (${t.detail}). What should I say, and schedule the next follow-up.` },
  test_drive: { tab: 'sales', prompt: (t) => `${t.title} (${t.detail}). What should I do next?` },
  allot_vehicle: { tab: 'sales', prompt: (t) => `Allocate a car to booking ${t.recordId}.` },
  deliver_vehicle: { tab: 'sales', prompt: (t) => `Hand over the car for booking ${t.recordId}.` },
  issue_invoice: { tab: 'finance', prompt: (t) => `Issue the invoice for booking ${t.recordId}.` },
  collect_payment: { tab: 'finance', prompt: (t) => `What is still due on invoice ${t.recordId}, and how should I follow it up?` },
};

/**
 * Today's overdue and due work for this chat tab, each a button that asks the assistant to prepare it. Shown on an
 * empty chat; nothing when there is nothing due or the tasks cannot be loaded.
 */
export function TodayTasks({ tab, onAsk }: { tab: string; onAsk: (prompt: string) => void }) {
  const { state } = useApiQuery((signal) => getPendingTasks(signal), []);
  if (state.status !== 'success') return null;
  const due = state.data.tasks.filter((t) => t.urgency !== 'upcoming' && ASK[t.type].tab === tab);
  if (due.length === 0) return null;
  const overdue = due.filter((t) => t.urgency === 'overdue').length;
  return (
    <section className={styles.today} aria-label="Due today">
      <p className={styles.todayTitle}>
        Today · {plural(due.length, 'task')}
        {overdue > 0 && <span className={styles.todayLate}>{overdue} overdue</span>}
      </p>
      <ul className={styles.todayList}>
        {due.slice(0, SHOWN).map((t) => (
          <li key={t.id}>
            <button type="button" className={styles.suggestion} onClick={() => onAsk(ASK[t.type].prompt(t))}>
              <span className={styles.todayTask}>{t.title}</span>
              <span className={styles.todayDetail}>
                {t.urgency === 'overdue' ? 'Overdue' : 'Due today'} · {t.detail}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
