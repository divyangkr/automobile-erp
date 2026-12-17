'use client';

import { useState } from 'react';
import type { FinanceTask, FinanceTaskType, PaymentMode, Permission } from '@erp/shared-types';
import { optional } from '@/components/crm/shared';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SelectField, TextField } from '@/components/ui/FormField';
import { Modal } from '@/components/ui/Modal';
import { TaskList, type TaskItem } from '@/components/ui/TaskList';
import { listFinanceTasks, updateExpense } from '@/lib/api/finance';
import { useAuth } from '@/lib/auth/AuthProvider';
import { localToday } from '@/lib/dashboard/date-range';
import { useForm } from '@/lib/forms/useForm';
import { rules } from '@/lib/forms/validation';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { labelOptions, PAYMENT_MODE } from '@/lib/sales/labels';
import { PaymentForm } from './InvoiceDetail';
import { NewInvoice } from './NewInvoice';
import { rupees } from './shared';
import records from '@/components/ui/Records.module.css';

const KIND: Record<FinanceTaskType, { action: string; permission: Permission; href: (id: string) => string }> = {
  issue_invoice: { action: 'Invoice', permission: 'invoices:write', href: (id) => `/sales/bookings/${id}` },
  collect_payment: { action: 'Record payment', permission: 'payments:write', href: (id) => `/finance/invoices/${id}` },
  pay_bill: { action: 'Mark paid', permission: 'expenses:write', href: () => '/finance/expenses?status=due' },
};
const URGENCY = { overdue: 'overdue', due_today: 'today', upcoming: 'upcoming' } as const;

/**
 * What Accounts has to do, whatever period the page shows: bookings to invoice, balances to collect and bills to pay,
 * longest wait first. Each button opens its form here. `onChanged` refreshes the figures on the page.
 */
export function FinanceToDo({ onChanged }: { onChanged: () => void }) {
  const { can } = useAuth();
  const { state, reload } = useApiQuery((signal) => listFinanceTasks(signal), [], { keepData: true });
  const [open, setOpen] = useState<FinanceTask>();
  const [notice, setNotice] = useState<string>();
  const close = () => setOpen(undefined);
  const done = (text: string) => {
    close();
    setNotice(text);
    reload();
    onChanged();
  };

  const tasks = state.status === 'success' ? state.data : [];
  const overdue = tasks.filter((t) => t.urgency === 'overdue').length;
  const item = (t: FinanceTask): TaskItem => {
    const kind = KIND[t.type];
    return {
      id: t.id,
      title: t.title,
      href: kind.href(t.recordId),
      context: `${rupees(t.amount)} · ${t.detail}`,
      due: t.dueOn,
      urgency: URGENCY[t.urgency],
      action: can(kind.permission) ? { label: kind.action, onSelect: () => (setNotice(undefined), setOpen(t)) } : undefined,
    };
  };

  return (
    <>
      {notice && <Alert tone="success">{notice}</Alert>}
      <Card title="To do" tag={tasks.length > 0 ? [`${tasks.length} open`, overdue > 0 && { label: `${overdue} overdue`, tone: 'danger' }] : undefined} flush>
        <AsyncContent
          state={state}
          onRetry={reload}
          loadingLabel="Loading to-do list…"
          isEmpty={(rows) => rows.length === 0}
          empty={<EmptyState art="done" title="All caught up">Nothing to invoice, collect or pay.</EmptyState>}
        >
          {(rows) => <TaskList items={rows.map(item)} limit={5} seeAll={{ label: 'See all' }} />}
        </AsyncContent>
      </Card>

      {open?.type === 'issue_invoice' && <NewInvoice bookingId={open.recordId} onClose={close} onSaved={() => done('Invoice created. Its balance is now on this list, and the registration is open in RTO.')} />}
      {open?.type === 'collect_payment' && (
        <Modal title="Record a payment" description={`Invoice ${open.detail} · outstanding ${rupees(open.amount)}`} onClose={close}>
          <PaymentForm invoice={{ id: open.recordId, outstanding: open.amount }} onCancel={close} onSaved={done} />
        </Modal>
      )}
      {open?.type === 'pay_bill' && (
        <Modal title="Mark as paid" description={`${open.title} · ${rupees(open.amount)}`} onClose={close}>
          <PayBillForm task={open} onCancel={close} onSaved={done} />
        </Modal>
      )}
    </>
  );
}

function PayBillForm({ task, onSaved, onCancel }: { task: FinanceTask; onSaved: (text: string) => void; onCancel: () => void }) {
  const [initialValues] = useState(() => ({ paidOn: localToday(), mode: 'bank_transfer', reference: '' }));
  const form = useForm({
    initialValues,
    rules: { paidOn: [rules.required('Paid on')], mode: [rules.required('Mode')] },
    onSubmit: async (values) => {
      const reference = optional(values.reference);
      await updateExpense(task.recordId, {
        paid: true,
        expenseDate: values.paidOn,
        mode: values.mode as PaymentMode,
        ...(reference ? { reference } : {}),
      });
      onSaved(`${rupees(task.amount)} bill marked as paid. It now counts in expenses.`);
    },
  });
  return (
    <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      <div className={records.formGrid}>
        <TextField label="Paid on" type="date" required max={localToday()} {...form.field('paidOn')} />
        <SelectField label="Mode" required options={labelOptions(PAYMENT_MODE)} {...form.field('mode')} />
        <TextField label="Reference" maxLength={100} placeholder="UTR or cheque number" {...form.field('reference')} />
      </div>
      <div className={records.formActions}>
        <Button variant="secondary" onClick={onCancel} disabled={form.submitting}>
          Cancel
        </Button>
        <Button type="submit" loading={form.submitting}>
          Mark paid
        </Button>
      </div>
    </form>
  );
}
