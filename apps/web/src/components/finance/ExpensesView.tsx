'use client';

import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import type { Expense, ExpenseCategory, PaymentMode } from '@erp/shared-types';
import { nullable, optional } from '@/components/crm/shared';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Button } from '@/components/ui/Button';
import { Code, DataTable, IdentityCell, type Column } from '@/components/ui/DataTable';
import { FieldGroup, RupeeField, SelectField, TextField } from '@/components/ui/FormField';
import { TableCard } from '@/components/ui/TableCard';
import { createExpense, deleteExpense, listExpenses, updateExpense } from '@/lib/api/finance';
import { errorMessage } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/AuthProvider';
import { localToday } from '@/lib/dashboard/date-range';
import { EXPENSE_CATEGORY } from '@/lib/finance/labels';
import { formatShortDate, plural } from '@/lib/format';
import { useForm } from '@/lib/forms/useForm';
import { rules } from '@/lib/forms/validation';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { useDebouncedValue } from '@/lib/hooks/useDebouncedValue';
import { PAYMENT_MODE, labelOptions } from '@/lib/sales/labels';
import { DuePaymentBadge, isExpenseDue, parseRupees, rupees, wholeRupees } from './shared';
import records from '@/components/ui/Records.module.css';
import { ComboField } from '@/components/ui/ComboField';
import { FilterBar } from '@/components/ui/FilterBar';
import { RowMenu } from '@/components/ui/RowMenu';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import type { PhoneRow } from '@/components/ui/PhoneList';
import { largestParts } from '@/components/ui/SummaryCard';
import { CategoryTile } from '@/components/ui/TableIcons';
import { monthLabel, monthSpan } from '@/lib/dates';

interface Notice {
  tone: 'success' | 'error' | 'info';
  text: string;
}

const STATUS_OPTIONS = [
  { value: 'paid', label: 'Paid' },
  { value: 'due', label: 'Payables (unpaid)' },
];

/**
 * Dealership expenses: list with filters; add, edit and (administrators) delete. ?category= and ?status= preset the
 * filters. Unpaid or undated expenses are due payments.
 */
export function ExpensesView() {
  const confirm = useConfirm();
  const { can } = useAuth();
  const params = useSearchParams();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(params.get('category') ?? '');
  const [status, setStatus] = useState(params.get('status') === 'due' || params.get('status') === 'paid' ? params.get('status')! : '');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [editing, setEditing] = useState<Expense | 'new'>();
  const [notice, setNotice] = useState<Notice>();
  const debouncedSearch = useDebouncedValue(search.trim());
  const canWrite = can('expenses:write');
  const canDelete = can('expenses:delete');

  const { state: query, reload } = useApiQuery(
    (signal) =>
      listExpenses(
        {
          search: debouncedSearch || undefined,
          category: (category as ExpenseCategory) || undefined,
          status: (status as 'paid' | 'due') || undefined,
          from: from || undefined,
          to: to || undefined,
        },
        signal,
      ),
    [debouncedSearch, category, status, from, to],
    { keepData: true, enabled: can('expenses:read') },
  );

  const filtered = Boolean(search || category || status || from || to);
  const clear = () => {
    setSearch('');
    setCategory('');
    setStatus('');
    setFrom('');
    setTo('');
  };
  const total = query.status === 'success' ? query.data.reduce((sum, e) => sum + e.amount, 0) : 0;

  const saved = (text: string) => {
    setEditing(undefined);
    setNotice({ tone: 'success', text });
    reload();
  };

  const remove = async (expense: Expense) => {
    if (!(await confirm({ title: `Delete expense ${expense.id}?`, message: `${expense.description}. This cannot be undone.`, confirmLabel: 'Delete expense', tone: 'danger' }))) return;
    try {
      await deleteExpense(expense.id);
      saved(`Expense ${expense.id} deleted.`);
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error) });
    }
  };

  const rowActions = (e: Expense) => [
    canWrite && { label: 'Edit', ariaLabel: `Edit ${e.id}`, onSelect: () => (setNotice(undefined), setEditing(e)) },
    canDelete && { label: 'Delete', ariaLabel: `Delete ${e.id}`, onSelect: () => void remove(e), danger: true },
  ];

  const phone: PhoneRow<Expense> = {
    icon: (e) => <CategoryTile category={e.category} />,
    title: (e) => e.description,
    detail: (e) => [EXPENSE_CATEGORY[e.category], e.paidTo, e.mode && PAYMENT_MODE[e.mode]].filter(Boolean).join(' · '),
    value: (e) => rupees(e.amount),
    note: (e) => (isExpenseDue(e) ? <DuePaymentBadge /> : formatShortDate(e.expenseDate!)),
    actions: rowActions,
    group: (e) => (e.expenseDate ? monthLabel(e.expenseDate) : 'No date'),
    groupNote: (rows) => rupees(rows.reduce((sum, e) => sum + e.amount, 0)),
  };

  const columns: Column<Expense>[] = [
    {
      key: 'description',
      header: 'Expense',
      render: (e) => (
        <IdentityCell
          primary={e.description}
          secondary={
            <>
              <Code>{e.id}</Code> · {EXPENSE_CATEGORY[e.category]}
            </>
          }
        />
      ),
    },
    {
      key: 'date',
      header: 'Date',
      render: (e) => (
        <div className={records.nameCell}>
          <span>{e.expenseDate ? formatShortDate(e.expenseDate) : <span className={records.muted}>No date</span>}</span>
          {isExpenseDue(e) && <DuePaymentBadge />}
        </div>
      ),
    },
    {
      key: 'paid',
      header: 'Paid to',
      render: (e) => (
        <div className={records.nameCell}>
          <span>{e.paidTo ?? <span className={records.muted}>—</span>}</span>
          {e.mode && (
            <span className={records.secondary}>
              {PAYMENT_MODE[e.mode]}
              {e.reference && (
                <>
                  {' · '}
                  <Code>{e.reference}</Code>
                </>
              )}
            </span>
          )}
        </div>
      ),
    },
    { key: 'amount', header: 'Amount', align: 'right', render: (e) => rupees(e.amount) },
    ...(canWrite || canDelete
      ? [
          {
            key: 'actions',
            header: 'Actions',
            align: 'right' as const,
            render: (e: Expense) => (
              <RowMenu label={`Actions for ${e.id}`} items={rowActions(e)} />
            ),
          },
        ]
      : []),
  ];

  if (!can('expenses:read')) {
    return (
      <Alert tone="error" title="Not allowed">
        Your role cannot view expenses.
      </Alert>
    );
  }

  return (
    <>
      <div className={records.stack}>
        {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
        {editing && (
          <Modal onClose={() => setEditing(undefined)} title={editing === 'new' ? 'Add expense' : `Edit expense ${editing.id}`}>
            <ExpenseForm
              key={editing === 'new' ? 'new' : editing.id}
              expense={editing === 'new' ? undefined : editing}
              onCancel={() => setEditing(undefined)}
              onSaved={saved}
            />
          </Modal>
        )}
        <TableCard
          page
          title="Expenses"
          count={query.status === 'success' ? query.data.length : undefined}
          one="expense"
          note={query.status === 'success' && `${rupees(total)} total`}
          summary={
            query.status === 'success'
              ? {
                  figure: rupees(total),
                  aside: [monthSpan(query.data.flatMap((e) => (e.expenseDate ? [e.expenseDate] : []))), plural(query.data.length, 'entry', 'entries')].filter(Boolean).join(' · '),
                  parts: largestParts(query.data, (e) => EXPENSE_CATEGORY[e.category], (e) => e.amount, { share: true }),
                }
              : undefined
          }
          filters={
            <FilterBar active={filtered} onClear={clear} what="expenses">
              <TextField label="Search" type="search" placeholder="Description, paid to or reference" value={search} onChange={(e) => setSearch(e.target.value)} />
              <ComboField label="Category" placeholder="All categories" options={labelOptions(EXPENSE_CATEGORY)} value={category} onChange={(e) => setCategory(e.target.value)} />
              <ComboField label="Status" placeholder="Paid and due" options={STATUS_OPTIONS} value={status} onChange={(e) => setStatus(e.target.value)} />
              <TextField label="From" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
              <TextField label="To" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
            </FilterBar>
          }
          action={canWrite ? <Button variant="add" onClick={() => (setNotice(undefined), setEditing('new'))}>Add expense</Button> : undefined}
        >
          <AsyncContent
            state={query}
            onRetry={reload}
            loadingLabel="Loading expenses…"
            isEmpty={(rows) => rows.length === 0}
            empty={
              <EmptyState onClear={filtered ? clear : undefined} art={filtered ? 'search' : 'papers'} title={filtered ? 'No expenses match these filters' : 'No expenses yet'}>
                {filtered ? 'Try a different search, or clear the filters.' : canWrite ? 'Record one with "Add expense".' : undefined}
              </EmptyState>
            }
          >
            {(rows) => <DataTable columns={columns} phone={phone} rows={rows} getRowKey={(e) => e.id} caption="Expenses" />}
          </AsyncContent>
        </TableCard>
      </div>
    </>
  );
}

function ExpenseForm({ expense, onSaved, onCancel }: { expense?: Expense; onSaved: (text: string) => void; onCancel: () => void }) {
  const [initialValues] = useState(() => ({
    category: expense?.category ?? '',
    description: expense?.description ?? '',
    amount: expense ? String(expense.amount) : '',
    expenseDate: expense ? (expense.expenseDate ?? '') : localToday(),
    paid: expense?.paid === false ? 'no' : 'yes',
    paidTo: expense?.paidTo ?? '',
    mode: expense?.mode ?? '',
    reference: expense?.reference ?? '',
  }));
  const form = useForm({
    initialValues,
    rules: {
      category: [rules.required('Category')],
      description: [rules.required('Description'), rules.minLength('Description', 3)],
      amount: [rules.required('Amount'), wholeRupees('Amount')],
    },
    onSubmit: async (values) => {
      const base = {
        category: values.category as ExpenseCategory,
        description: values.description.trim(),
        amount: parseRupees(values.amount) ?? 0,
        paid: values.paid === 'yes',
      };
      if (expense) {
        await updateExpense(expense.id, {
          ...base,
          expenseDate: nullable(values.expenseDate),
          paidTo: nullable(values.paidTo),
          mode: (values.mode as PaymentMode) || null,
          reference: nullable(values.reference),
        });
        onSaved(`Expense ${expense.id} saved.`);
      } else {
        const created = await createExpense({
          ...base,
          expenseDate: optional(values.expenseDate),
          paidTo: optional(values.paidTo),
          mode: (values.mode as PaymentMode) || undefined,
          reference: optional(values.reference),
        });
        onSaved(`Expense ${created.id} recorded: ${rupees(created.amount)}.`);
      }
    },
  });
  return (
    <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      <div className={records.formGrid}>
        <FieldGroup title="Expense">
          <SelectField label="Category" required placeholder="Choose a category" options={labelOptions(EXPENSE_CATEGORY)} {...form.field('category')} />
          <TextField label="Description" required maxLength={200} placeholder="e.g. Electricity bill, November" {...form.field('description')} />
          <RupeeField label="Amount (₹)" required {...form.field('amount')} />
          <TextField label="Expense date" type="date" max={localToday()} hint="Blank: treated as payable" {...form.field('expenseDate')} />
        </FieldGroup>
        <FieldGroup title="Payment">
          <SelectField
            label="Status"
            options={[
              { value: 'yes', label: 'Paid' },
              { value: 'no', label: 'Unpaid (payable)' },
            ]}
            {...form.field('paid')}
          />
          <TextField label="Paid to" maxLength={100} {...form.field('paidTo')} />
          <SelectField label="Mode" placeholder="Not recorded" options={labelOptions(PAYMENT_MODE)} {...form.field('mode')} />
          <TextField label="Reference" maxLength={100} placeholder="UTR, cheque or bill number" {...form.field('reference')} />
        </FieldGroup>
      </div>
      <div className={records.formActions}>
        <Button variant="secondary" onClick={onCancel} disabled={form.submitting}>
          Cancel
        </Button>
        <Button type="submit" loading={form.submitting}>
          {expense ? 'Save expense' : 'Add expense'}
        </Button>
      </div>
    </form>
  );
}
