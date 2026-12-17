'use client';

import { useState } from 'react';
import type { DepartmentView } from '@erp/shared-types';
import { nullable, optional } from '@/components/crm/shared';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Button } from '@/components/ui/Button';
import { DataTable, IdentityCell, type Column } from '@/components/ui/DataTable';
import { TextField } from '@/components/ui/FormField';
import { TableCard } from '@/components/ui/TableCard';
import { errorMessage } from '@/lib/api/client';
import { createDepartment, deleteDepartment, listDepartments, updateDepartment } from '@/lib/api/employees';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useForm } from '@/lib/forms/useForm';
import { rules } from '@/lib/forms/validation';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import records from '@/components/ui/Records.module.css';
import { RowMenu } from '@/components/ui/RowMenu';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import type { PhoneRow } from '@/components/ui/PhoneList';
import { TeamTile } from '@/components/ui/TableIcons';
import { plural } from '@/lib/format';
import { largestParts } from '@/components/ui/SummaryCard';

interface Notice {
  tone: 'success' | 'error';
  text: string;
}

/** Departments with head counts; add, rename and delete (empty departments only). */
export function DepartmentsView() {
  const confirm = useConfirm();
  const { can } = useAuth();
  const canWrite = can('employees:write');
  const canDelete = can('employees:delete');
  const { state, reload } = useApiQuery(listDepartments, [], { keepData: true });
  const [editing, setEditing] = useState<DepartmentView | 'new'>();
  const [notice, setNotice] = useState<Notice>();

  const saved = (text: string) => {
    setEditing(undefined);
    setNotice({ tone: 'success', text });
    reload();
  };

  const remove = async (d: DepartmentView) => {
    if (!(await confirm({ title: `Delete the ${d.name} department?`, message: 'This cannot be undone.', confirmLabel: 'Delete department', tone: 'danger' }))) return;
    try {
      await deleteDepartment(d.id);
      saved(`${d.name} deleted.`);
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error) });
    }
  };

  const rowActions = (d: DepartmentView) => [
    canWrite && { label: 'Edit', ariaLabel: `Edit ${d.name}`, onSelect: () => (setNotice(undefined), setEditing(d)) },
    canDelete && d.activeEmployees + d.inactiveEmployees === 0 && { label: 'Delete', ariaLabel: `Delete ${d.name}`, onSelect: () => void remove(d), danger: true },
  ];

  const phone: PhoneRow<DepartmentView> = {
    icon: () => <TeamTile />,
    title: (d) => d.name,
    detail: (d) => d.description ?? d.id,
    value: (d) => `${d.activeEmployees} active`,
    note: (d) => (d.inactiveEmployees > 0 ? `${d.inactiveEmployees} inactive` : undefined),
    actions: (d) => [{ label: 'See employees', href: `/employees?departmentId=${encodeURIComponent(d.id)}` }, ...rowActions(d)],
  };

  const columns: Column<DepartmentView>[] = [
    {
      key: 'name',
      header: 'Department',
      render: (d) => (
        <IdentityCell primary={d.name} href={`/employees?departmentId=${encodeURIComponent(d.id)}`} secondary={d.description ?? d.id} />
      ),
    },
    { key: 'active', header: 'Active', align: 'right', render: (d) => d.activeEmployees },
    { key: 'inactive', header: 'Inactive', align: 'right', render: (d) => d.inactiveEmployees },
    ...(canWrite || canDelete
      ? [
          {
            key: 'actions',
            header: 'Actions',
            align: 'right' as const,
            render: (d: DepartmentView) => (
              <RowMenu
                label={`Actions for ${d.name}`}
                items={rowActions(d)}
              />
            ),
          },
        ]
      : []),
  ];

  return (
    <>
      <div className={records.stack}>
        {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
        {editing && (
          <Modal onClose={() => setEditing(undefined)} title={editing === 'new' ? 'Add department' : `Edit ${editing.name}`}>
            <DepartmentForm
              key={editing === 'new' ? 'new' : editing.id}
              department={editing === 'new' ? undefined : editing}
              onCancel={() => setEditing(undefined)}
              onSaved={saved}
            />
          </Modal>
        )}
        <TableCard
          page
          title="Departments"
          count={state.status === 'success' ? state.data.length : undefined}
          one="department"
          summary={
            state.status === 'success'
              ? {
                  aside: plural(state.data.reduce((sum, d) => sum + d.activeEmployees, 0), 'active employee'),
                  parts: largestParts(state.data, (d) => d.name, (d) => d.activeEmployees, { keep: 3 }),
                }
              : undefined
          }
          action={canWrite ? <Button variant="add" onClick={() => (setNotice(undefined), setEditing('new'))}>Add department</Button> : undefined}
        >
          <AsyncContent
            state={state}
            onRetry={reload}
            loadingLabel="Loading departments…"
            isEmpty={(rows) => rows.length === 0}
            empty={<EmptyState art="people" title="No departments yet" />}
          >
            {(rows) => <DataTable columns={columns} phone={phone} rows={rows} getRowKey={(d) => d.id} caption="Departments" />}
          </AsyncContent>
        </TableCard>
      </div>
    </>
  );
}

function DepartmentForm({ department, onSaved, onCancel }: { department?: DepartmentView; onSaved: (text: string) => void; onCancel: () => void }) {
  const [initialValues] = useState({ name: department?.name ?? '', description: department?.description ?? '' });
  const form = useForm({
    initialValues,
    rules: { name: [rules.required('Name'), rules.minLength('Name', 2)] },
    onSubmit: async (values) => {
      if (department) {
        await updateDepartment(department.id, { name: values.name.trim(), description: nullable(values.description) });
        onSaved(`${values.name.trim()} saved.`);
      } else {
        const created = await createDepartment({ name: values.name.trim(), description: optional(values.description) });
        onSaved(`${created.name} department added.`);
      }
    },
  });
  return (
    <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      <div className={records.formGrid}>
        <TextField label="Name" required maxLength={60} {...form.field('name')} />
        <TextField label="Description" maxLength={300} {...form.field('description')} />
      </div>
      <div className={records.formActions}>
        <Button variant="secondary" onClick={onCancel} disabled={form.submitting}>
          Cancel
        </Button>
        <Button type="submit" loading={form.submitting}>
          {department ? 'Save department' : 'Add department'}
        </Button>
      </div>
    </form>
  );
}
