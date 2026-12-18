'use client';

import { useState } from 'react';
import type { PendingTask, PendingTaskType } from '@erp/shared-types';
import { getPendingTasks } from '@/lib/api/dashboard';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { formatDate, plural } from '@/lib/format';
import styles from './ChatLauncher.module.css';

/** Most shown on an empty chat; the Tasks view lists them all. */
const SHOWN = 4;

/** The chat tab that does each kind of task, and what to ask its assistant. */
const ASK: Record<PendingTaskType, { tab: 'sales' | 'finance'; prompt: (t: PendingTask) => string }> = {
  lead_follow_up: { tab: 'sales', prompt: (t) => `${t.title} (${t.detail}). What should I say, and schedule the next follow-up.` },
  test_drive: { tab: 'sales', prompt: (t) => `${t.title} (${t.detail}). What should I do next?` },
  allot_vehicle: { tab: 'sales', prompt: (t) => `Allocate a car to booking ${t.recordId}.` },
  deliver_vehicle: { tab: 'sales', prompt: (t) => `Hand over the car for booking ${t.recordId}.` },
  issue_invoice: { tab: 'finance', prompt: (t) => `Issue the invoice for booking ${t.recordId}.` },
  collect_payment: { tab: 'finance', prompt: (t) => `What is still due on booking ${t.recordId}, and how should I follow it up?` },
};

/** Whether this chat tab's assistant does any tasks. */
export const tabHasTasks = (tab: string) => Object.values(ASK).some((a) => a.tab === tab);

const dueLabel = (t: PendingTask) => (t.urgency === 'overdue' ? `Overdue, ${formatDate(t.dueOn)}` : t.urgency === 'due_today' ? 'Due today' : formatDate(t.dueOn));

interface Props {
  tab: string;
  onAsk: (prompt: string) => void;
}

function TaskList({ tasks, onAsk, disabled }: { tasks: PendingTask[]; onAsk: Props['onAsk']; disabled?: boolean }) {
  return (
    <ul className={styles.todayList}>
      {tasks.map((t) => (
        <li key={t.id}>
          <button type="button" className={styles.suggestion} disabled={disabled} onClick={() => onAsk(ASK[t.type].prompt(t))}>
            <span className={styles.todayTask}>{t.title}</span>
            <span className={styles.todayDetail}>
              {dueLabel(t)} · {t.detail}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * Today's overdue and due work for this chat tab, in a menu like the example questions, each a button that asks the assistant to prepare it. Shown on an
 * empty chat; nothing when there is nothing due or the tasks cannot be loaded.
 */
export function TodayTasks({ tab, onAsk }: Props) {
  const { state } = useApiQuery((signal) => getPendingTasks(signal), []);
  if (state.status !== 'success') return null;
  const due = state.data.tasks.filter((t) => t.urgency !== 'upcoming' && ASK[t.type].tab === tab);
  if (due.length === 0) return null;
  const overdue = due.filter((t) => t.urgency === 'overdue').length;
  return (
    <details name="chat-suggestions" className={styles.suggestionGroup}>
      <summary>
        <span className={styles.todayTitle}>
          Today · {plural(due.length, 'task')}
          {overdue > 0 && <span className={styles.todayLate}>{overdue} overdue</span>}
        </span>
      </summary>
      {due.slice(0, SHOWN).map((t) => (
        <button key={t.id} type="button" onClick={() => onAsk(ASK[t.type].prompt(t))}>
          <span className={styles.todayTask}>{t.title}</span>
          <span className={styles.todayDetail}>
            {dueLabel(t)} · {t.detail}
          </span>
        </button>
      ))}
    </details>
  );
}

type Group = 'pending' | 'new';

/** All of this chat tab's tasks, opened at any point in a chat: pending (past their date) and new (today and later). */
export function TasksView({ tab, onAsk, disabled }: Props & { disabled: boolean }) {
  const { state, reload } = useApiQuery((signal) => getPendingTasks(signal), []);
  const [chosen, setChosen] = useState<Group>();
  if (state.status === 'error') {
    return (
      <div className={styles.failed} role="alert">
        <p>Tasks could not be loaded.</p>
        <button type="button" className={styles.newChat} onClick={reload}>
          Try again
        </button>
      </div>
    );
  }
  if (state.status !== 'success') return <p className={styles.emptyText}>Loading…</p>;

  const own = state.data.tasks.filter((t) => ASK[t.type].tab === tab);
  const groups: Record<Group, PendingTask[]> = {
    pending: own.filter((t) => t.urgency === 'overdue'),
    new: own.filter((t) => t.urgency !== 'overdue'),
  };
  const group = chosen ?? (groups.pending.length > 0 ? 'pending' : 'new');
  return (
    <section aria-label="Tasks">
      <div className={styles.taskGroups} role="group" aria-label="Show">
        {(['pending', 'new'] as const).map((g) => (
          <button key={g} type="button" aria-pressed={g === group} className={`${styles.taskGroup} ${g === group ? styles.taskGroupActive : ''}`} onClick={() => setChosen(g)}>
            {g === 'pending' ? 'Pending' : 'New'} ({groups[g].length})
          </button>
        ))}
      </div>
      {groups[group].length > 0 ? (
        <TaskList tasks={groups[group]} onAsk={onAsk} disabled={disabled} />
      ) : (
        <p className={styles.emptyText}>{group === 'pending' ? 'Nothing is overdue.' : 'Nothing is due today or later.'}</p>
      )}
    </section>
  );
}
