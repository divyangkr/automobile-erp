'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { AttendanceRecord, EmployeeDetail as Detail, RoleKey } from '@erp/shared-types';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SeeAll } from '@/components/ui/SeeAll';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { SelectField, TextField } from '@/components/ui/FormField';
import { listRoles, usersApi } from '@/lib/api/admin';
import { errorMessage } from '@/lib/api/client';
import { changeEmployeeStatus, deleteEmployee, getEmployee } from '@/lib/api/employees';
import { useAuth } from '@/lib/auth/AuthProvider';
import { SUGGESTED_ROLE } from '@/lib/employees/labels';
import { formatDate, formatShortDate } from '@/lib/format';
import { useForm } from '@/lib/forms/useForm';
import { rules } from '@/lib/forms/validation';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { EmployeeForm } from './EmployeeForm';
import { AttendanceBadge, EmployeeStatusBadge } from './shared';
import records from '@/components/ui/Records.module.css';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { NextStep } from '@/components/ui/NextStep';
import { RowMenu } from '@/components/ui/RowMenu';
import { DayTile } from '@/components/ui/TableIcons';
import { dayLabel } from '@/lib/dates';

interface Notice {
  tone: 'success' | 'error' | 'info';
  text: string;
}

/** Which of the access popups is open. */
type AccessMode = 'view' | 'create' | 'role';

const ATTENDANCE_COLUMNS: Column<AttendanceRecord>[] = [
  { key: 'date', header: 'Date', render: (a) => formatShortDate(a.date) },
  { key: 'status', header: 'Status', render: (a) => <AttendanceBadge status={a.status} /> },
  { key: 'notes', header: 'Notes', render: (a) => a.notes ?? <span className={records.muted}>—</span> },
];

/** One employee: profile, status, application access and attendance. */
export function EmployeeDetail({ id, created = false }: { id: string; created?: boolean }) {
  const confirm = useConfirm();
  const { can, user } = useAuth();
  const router = useRouter();
  const { state, reload } = useApiQuery((signal) => getEmployee(id, signal), [id], { keepData: true });
  const [notice, setNotice] = useState<Notice | undefined>(created ? { tone: 'success', text: 'Employee added.' } : undefined);
  const [editing, setEditing] = useState(false);
  const [access, setAccess] = useState<AccessMode>('view');
  const [busy, setBusy] = useState(false);
  const canWrite = can('employees:write');

  const done = (next: Notice) => {
    setNotice(next);
    setEditing(false);
    reload();
  };

  const run = async (action: () => Promise<unknown>, success: string) => {
    setBusy(true);
    try {
      await action();
      done({ tone: 'success', text: success });
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  const deactivate = async (e: Detail) => {
    const access = e.account?.active ? ' Their application access will be disabled at once.' : '';
    if (!(await confirm({ title: `Make ${e.fullName} inactive?`, message: `They can no longer be given new work.${access}`, confirmLabel: 'Make inactive', tone: 'danger' }))) return;
    void run(() => changeEmployeeStatus(e.id, 'inactive'), `${e.fullName} is now inactive.${access}`);
  };

  const remove = async (e: Detail) => {
    if (!(await confirm({ title: `Delete ${e.fullName} (${e.id})?`, message: 'Only for a record added by mistake. This cannot be undone.', confirmLabel: 'Delete employee', tone: 'danger' }))) return;
    setBusy(true);
    try {
      await deleteEmployee(e.id);
      router.push('/employees');
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error) });
      setBusy(false);
    }
  };

  const notFound = state.status === 'error' && /not found/i.test(state.message);

  return (
    <>
      <Link href="/employees" className={records.back}>
        ← All employees
      </Link>
      {notFound ? (
        <Alert tone="error" title="Employee not found">
          There is no employee with ID {id}.
        </Alert>
      ) : (
        <AsyncContent state={state} onRetry={reload} loadingLabel="Loading employee…">
          {(e) => (
            <div className={records.stack}>
              <div className={records.titleRow}>
                <h1 className={records.heading}>{e.fullName}</h1>
                <EmployeeStatusBadge status={e.status} />
                <span className={records.muted}>
                  {e.id} · {e.designation}, {e.departmentName}
                </span>
                <div className={records.titleActions}>
                  {canWrite && (
                    <Button size="sm" variant="secondary" onClick={() => setEditing(true)} disabled={busy}>
                      Edit
                    </Button>
                  )}
                  <RowMenu
                    label={`More actions for ${e.fullName}`}
                    disabled={busy}
                    items={[
                      canWrite && e.status === 'active' && e.id !== user?.employeeId && { label: 'Make inactive', onSelect: () => void deactivate(e), danger: true },
                      can('employees:delete') && { label: 'Delete', onSelect: () => void remove(e), danger: true },
                    ]}
                  />
                </div>
              </div>

              {canWrite && e.status === 'inactive' ? (
                <NextStep title="Reactivate if they are back" detail={e.inactiveFrom ? `Inactive since ${formatDate(e.inactiveFrom)}` : undefined}>
                  <Button
                    onClick={() => void run(() => changeEmployeeStatus(e.id, 'active'), `${e.fullName} is active again. Application access stays disabled until it is enabled.`)}
                    disabled={busy}
                  >
                    Reactivate
                  </Button>
                </NextStep>
              ) : can('users:write') && can('users:read') && e.status === 'active' && !e.account ? (
                <NextStep title="Give them access to the app" detail="They cannot sign in yet">
                  <Button onClick={() => setAccess('create')}>Give access</Button>
                </NextStep>
              ) : null}

              {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
              {e.status === 'inactive' && (
                <Alert tone="info" title="Inactive employee">
                  Inactive{e.inactiveFrom ? ` since ${formatDate(e.inactiveFrom)}` : ''}. They cannot sign in, be given new leads, test drives,
                  quotations, bookings or deliveries, or have attendance recorded. Their past records are kept.
                </Alert>
              )}

              <div className={records.columns}>
                <div className={records.sideStack}>
                  <Card title="Profile">
                    {editing && (
                      <Modal title={`Edit ${e.fullName}`} size="lg" onClose={() => setEditing(false)}>
                        <EmployeeForm employee={e} onCancel={() => setEditing(false)} onSaved={() => done({ tone: 'success', text: 'Employee saved.' })} />
                      </Modal>
                    )}
                    <Profile employee={e} />
                  </Card>
                  {can('users:read') && <AccessCard employee={e} onDone={done} mode={access} setMode={setAccess} />}
                </div>
                <Card
                  title="Attendance"
                  actions={<SeeAll href={`/employees/attendance?employeeId=${encodeURIComponent(e.id)}`} />}
                  tag={[
                    'This month',
                    { label: `${e.attendanceThisMonth.present} present`, tone: 'success' },
                    e.attendanceThisMonth.absent > 0 && { label: `${e.attendanceThisMonth.absent} absent`, tone: 'warning' },
                    e.attendanceThisMonth.leave > 0 && `${e.attendanceThisMonth.leave} leave`,
                  ]}
                  flush
                >
                  {e.recentAttendance.length === 0 ? (
                    <EmptyState art="calendar" title="No attendance recorded" />
                  ) : (
                    <DataTable compact columns={ATTENDANCE_COLUMNS} phone={{ icon: () => <DayTile />, title: (a) => dayLabel(a.date), detail: (a) => a.notes, value: (a) => <AttendanceBadge status={a.status} /> }} rows={e.recentAttendance} getRowKey={(a) => a.id} caption="Recent attendance" />
                  )}
                </Card>
              </div>
            </div>
          )}
        </AsyncContent>
      )}
    </>
  );
}

function Profile({ employee: e }: { employee: Detail }) {
  return (
    <dl className={records.details}>
      <div>
        <dt>Department</dt>
        <dd>
          <Link href={`/employees?departmentId=${encodeURIComponent(e.departmentId)}`} className={records.link}>
            {e.departmentName}
          </Link>
        </dd>
      </div>
      <div>
        <dt>Designation</dt>
        <dd>{e.designation}</dd>
      </div>
      <div>
        <dt>Phone</dt>
        <dd>{e.phone}</dd>
      </div>
      <div>
        <dt>Email</dt>
        <dd>{e.email}</dd>
      </div>
      <div>
        <dt>Joined</dt>
        <dd>{formatDate(e.joinedOn)}</dd>
      </div>
      {e.address && (
        <div className={records.wide}>
          <dt>Address</dt>
          <dd>{e.address}</dd>
        </div>
      )}
    </dl>
  );
}

/** The linked application account: give access, change the role, disable or enable it (users:write). */
function AccessCard({
  employee: e,
  onDone,
  mode,
  setMode,
}: {
  employee: Detail;
  onDone: (notice: Notice) => void;
  mode: AccessMode;
  setMode: (mode: AccessMode) => void;
}) {
  const { can, user } = useAuth();
  const canWrite = can('users:write');
  const roles = useApiQuery(listRoles, [], { enabled: canWrite });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const account = e.account;
  const self = account?.userId === user?.id;
  const roleOptions = roles.state.status === 'success' ? roles.state.data.map((r) => ({ value: r.id, label: r.name })) : [];

  const toggle = async () => {
    if (!account) return;
    setBusy(true);
    setError(undefined);
    try {
      await usersApi.update(account.userId, { active: !account.active });
      onDone({ tone: 'success', text: `Application access ${account.active ? 'disabled' : 'enabled'} for ${e.fullName}.` });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title="Application access"
      tag={account ? account.email : 'No account'}
      actions={
        canWrite && mode === 'view' && account && !self ? (
          <div className={records.rowActions}>
            <Button size="sm" variant="secondary" onClick={() => setMode('role')} disabled={busy}>
              Change role
            </Button>
            {(account.active || e.status === 'active') && (
              <Button size="sm" variant="secondary" onClick={() => void toggle()} disabled={busy}>
                {account.active ? 'Disable access' : 'Enable access'}
              </Button>
            )}
          </div>
        ) : undefined
      }
    >
      {error && <Alert tone="error">{error}</Alert>}
      {mode === 'create' && (
        <Modal title={`Give ${e.fullName} access`} description="A sign-in account with a role" onClose={() => setMode('view')}>
          <CreateAccountForm employee={e} roleOptions={roleOptions} onCancel={() => setMode('view')} onSaved={(text) => (setMode('view'), onDone({ tone: 'success', text }))} />
        </Modal>
      )}
      {mode === 'role' && account && (
        <Modal title={`Change ${e.fullName}'s role`} description={account.email} onClose={() => setMode('view')}>
          <RoleForm employee={e} roleOptions={roleOptions} onCancel={() => setMode('view')} onSaved={(text) => (setMode('view'), onDone({ tone: 'success', text }))} />
        </Modal>
      )}
      {account ? (
        <dl className={records.details}>
          <div>
            <dt>Sign-in email</dt>
            <dd>{account.email}</dd>
          </div>
          <div>
            <dt>Role</dt>
            <dd>{account.roleName}</dd>
          </div>
          <div>
            <dt>Access</dt>
            <dd>{account.active && e.status === 'active' ? 'Can sign in' : 'Disabled'}</dd>
          </div>
          {e.status === 'inactive' && (
            <div className={records.wide}>
              <dt>Note</dt>
              <dd>Inactive employees cannot be given access. Reactivate the employee first.</dd>
            </div>
          )}
          {self && (
            <div className={records.wide}>
              <dt>Note</dt>
              <dd>This is your own account; another administrator changes it.</dd>
            </div>
          )}
        </dl>
      ) : (
        <p className={records.secondary}>
          {e.status === 'inactive'
            ? 'Inactive employees cannot be given application access.'
            : canWrite
              ? 'This employee cannot sign in. Giving access creates an account with a role.'
              : 'This employee cannot sign in.'}
        </p>
      )}
    </Card>
  );
}

function CreateAccountForm({
  employee,
  roleOptions,
  onSaved,
  onCancel,
}: {
  employee: Detail;
  roleOptions: { value: string; label: string }[];
  onSaved: (text: string) => void;
  onCancel: () => void;
}) {
  const [initialValues] = useState(() => ({ email: employee.email, role: SUGGESTED_ROLE[employee.departmentName] ?? '', password: '' }));
  const form = useForm({
    initialValues,
    rules: {
      email: [rules.required('Email'), rules.email()],
      role: [rules.required('Role')],
      password: [rules.required('Temporary password'), rules.minLength('Temporary password', 8)],
    },
    onSubmit: async (values) => {
      await usersApi.create({
        name: employee.fullName,
        email: values.email.trim(),
        role: values.role as RoleKey,
        password: values.password,
        employeeId: employee.id,
      });
      onSaved(`${employee.fullName} can now sign in as ${values.email.trim()}.`);
    },
  });
  return (
    <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      <div className={records.formGrid}>
        <TextField label="Sign-in email" type="email" required autoComplete="off" {...form.field('email')} />
        <SelectField label="Role" required placeholder="Choose a role" options={roleOptions} {...form.field('role')} />
        <TextField label="Temporary password" type="password" required autoComplete="new-password" hint="At least 8 characters" {...form.field('password')} />
      </div>
      <div className={records.formActions}>
        <Button variant="secondary" onClick={onCancel} disabled={form.submitting}>
          Cancel
        </Button>
        <Button type="submit" loading={form.submitting}>
          Create account
        </Button>
      </div>
    </form>
  );
}

function RoleForm({
  employee,
  roleOptions,
  onSaved,
  onCancel,
}: {
  employee: Detail;
  roleOptions: { value: string; label: string }[];
  onSaved: (text: string) => void;
  onCancel: () => void;
}) {
  const account = employee.account!;
  const [initialValues] = useState({ role: account.role as string });
  const form = useForm({
    initialValues,
    rules: { role: [rules.required('Role')] },
    onSubmit: async (values) => {
      await usersApi.update(account.userId, { role: values.role as RoleKey });
      const label = roleOptions.find((r) => r.value === values.role)?.label ?? values.role;
      onSaved(`${employee.fullName} now has the ${label} role. It applies to their next request.`);
    },
  });
  return (
    <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      <SelectField label="Role" required options={roleOptions} {...form.field('role')} />
      <div className={records.formActions}>
        <Button variant="secondary" onClick={onCancel} disabled={form.submitting}>
          Cancel
        </Button>
        <Button type="submit" loading={form.submitting}>
          Save role
        </Button>
      </div>
    </form>
  );
}
