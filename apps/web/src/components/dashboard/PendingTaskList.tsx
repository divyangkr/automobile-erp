import type { PendingTask } from '@erp/shared-types';
import { TaskList, type TaskItem } from '@/components/ui/TaskList';
import { useAuth } from '@/lib/auth/AuthProvider';

/**
 * Where each kind of task is worked on, and the button that does it. A booking task that came from a lead opens that
 * deal's page for users who can read leads (Sales), where its next step opens the right popup; other roles keep the
 * Sales or Finance page.
 */
export function taskAction(task: PendingTask, canReadLeads = false): { label: string; href: string } {
  const deal = canReadLeads && task.leadId ? `/crm/leads/${task.leadId}` : undefined;
  switch (task.type) {
    case 'lead_follow_up':
      return task.recordId.startsWith('LEAD-')
        ? { label: 'Follow up', href: `/crm/leads/${task.recordId}` }
        : { label: 'Follow up', href: '/crm/follow-ups' };
    case 'test_drive':
      return { label: 'Open', href: '/crm/test-drives' };
    case 'allot_vehicle':
      return { label: 'Allocate', href: deal ?? `/sales/bookings/${task.recordId}` };
    case 'issue_invoice':
      return { label: 'Invoice', href: deal ?? `/finance/invoices/new?bookingId=${task.recordId}` };
    case 'collect_payment':
      return task.recordId.startsWith('INV-')
        ? { label: 'Collect', href: `/finance/invoices/${task.recordId}` }
        : { label: 'Collect', href: deal ?? `/sales/bookings/${task.recordId}` };
    case 'deliver_vehicle':
      return { label: 'Hand over', href: deal ?? `/sales/bookings/${task.recordId}` };
  }
}

const URGENCY = { overdue: 'overdue', due_today: 'today', upcoming: 'upcoming' } as const;

/** The dashboard's pending tasks: overdue first, each with its action. */
export function PendingTaskList({ tasks }: { tasks: PendingTask[] }) {
  const { can } = useAuth();
  const items: TaskItem[] = tasks.map((task) => {
    const action = taskAction(task, can('leads:read'));
    return {
      id: task.id,
      title: task.title,
      href: action.href,
      context: task.detail,
      due: task.dueOn,
      urgency: URGENCY[task.urgency],
      action,
    };
  });
  return <TaskList items={items} limit={6} seeAll={{ label: 'See all tasks' }} />;
}
