'use client';

import { useState } from 'react';
import type { Permission, PermissionAction, PermissionResource, Role, User } from '@erp/shared-types';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Avatar, Code, DataTable, IdentityCell, type Column } from '@/components/ui/DataTable';
import { PageHeader } from '@/components/ui/PageHeader';
import { listRoles, usersApi } from '@/lib/api/admin';
import { errorMessage } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { CreateUserForm } from './CreateUserForm';
import styles from './UsersAdmin.module.css';
import { TableCard } from '@/components/ui/TableCard';
import { RecordsTile, RoleName } from '@/components/ui/TableIcons';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { RowMenu } from '@/components/ui/RowMenu';
import { largestParts } from '@/components/ui/SummaryCard';

interface Notice {
  tone: 'success' | 'error';
  text: string;
}

async function loadUsersAndRoles(signal: AbortSignal): Promise<{ users: User[]; roles: Role[] }> {
  const [users, roles] = await Promise.all([usersApi.list(signal), listRoles(signal)]);
  return { users, roles };
}

const ACTIONS: { key: PermissionAction; label: string }[] = [
  { key: 'read', label: 'View' },
  { key: 'write', label: 'Edit' },
  { key: 'delete', label: 'Delete' },
  { key: 'approve', label: 'Approve' },
];

/** What a role may do with one kind of record. Each action keeps its place, so columns can be compared at a glance. */
function Allowed({ role, resource }: { role: Role; resource: PermissionResource }) {
  const allowed = ACTIONS.filter((a) => role.permissions.includes(`${resource}:${a.key}` as Permission));
  if (allowed.length === 0) return <span className={styles.muted}>No access</span>;
  return (
    <ul className={styles.allowed}>
      {ACTIONS.map((a) => (allowed.includes(a) ? <li key={a.key}>{a.label}</li> : <li key={a.key} className={styles.notAllowed} aria-hidden="true" />))}
    </ul>
  );
}

/** User administration: list, create, activate/deactivate and delete users; view role permissions. */
export function UsersAdmin() {
  const confirm = useConfirm();
  const { user: currentUser, can } = useAuth();
  const { state, reload } = useApiQuery(loadUsersAndRoles);
  const [showForm, setShowForm] = useState(false);
  const [notice, setNotice] = useState<Notice>();
  const [pendingId, setPendingId] = useState<string>();

  const canWrite = can('users:write');
  const canDelete = can('users:delete');

  const runAction = async (userId: string, action: () => Promise<unknown>, success: string) => {
    setPendingId(userId);
    setNotice(undefined);
    try {
      await action();
      setNotice({ tone: 'success', text: success });
      reload();
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error) });
    } finally {
      setPendingId(undefined);
    }
  };

  const toggleActive = (user: User) =>
    runAction(
      user.id,
      () => usersApi.update(user.id, { active: !user.active }),
      `${user.name} has been ${user.active ? 'deactivated' : 'activated'}.`,
    );

  const remove = async (user: User) => {
    if (!(await confirm({ title: `Delete ${user.name}?`, message: 'This cannot be undone.', confirmLabel: 'Delete user', tone: 'danger' }))) return;
    void runAction(user.id, () => usersApi.remove(user.id), `${user.name} has been deleted.`);
  };

  const rowActions = (user: User) =>
    user.id === currentUser?.id || pendingId === user.id
      ? []
      : [
          canWrite && { label: user.active ? 'Deactivate' : 'Activate', onSelect: () => void toggleActive(user) },
          canDelete && { label: 'Delete', onSelect: () => void remove(user), danger: true },
        ];

  return (
    <>
      <PageHeader inBar title="Users & roles" />

      <div className={styles.stack}>
        {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

        {showForm && state.status === 'success' && (
          <Modal title="New user" description="Can sign in straight away" onClose={() => setShowForm(false)}>
            <CreateUserForm
              roles={state.data.roles}
              onCancel={() => setShowForm(false)}
              onCreated={(user) => {
                setShowForm(false);
                setNotice({ tone: 'success', text: `${user.name} has been added.` });
                reload();
              }}
            />
          </Modal>
        )}

        <TableCard
          title="Users"
          count={state.status === 'success' ? state.data.users.length : undefined}
          one="user"
          summary={
            state.status === 'success'
              ? {
                  aside: `${state.data.users.filter((user) => user.active).length} active`,
                  parts: largestParts(state.data.users, (user) => state.data.roles.find((role) => role.id === user.role)?.name ?? user.role, undefined, { keep: 3 }),
                }
              : {}
          }
          action={
            canWrite ? (
              <Button variant="add" onClick={() => setShowForm(true)} disabled={state.status !== 'success'}>
                Add user
              </Button>
            ) : undefined
          }
        >
          <AsyncContent
            state={state}
            onRetry={reload}
            loadingLabel="Loading users…"
            isEmpty={(data) => data.users.length === 0}
            empty={<EmptyState art="people" title="No users yet">Add a user to give someone access.</EmptyState>}
          >
            {({ users, roles }) => {
              const roleNames = new Map(roles.map((role) => [role.id, role.name]));
              const columns: Column<User>[] = [
                {
                  key: 'user',
                  header: 'User',
                  render: (user) => (
                    <IdentityCell
                      icon={<Avatar name={user.name} />}
                      primary={user.name}
                      tag={user.id === currentUser?.id ? 'You' : undefined}
                      href={user.employeeId ? `/employees/${encodeURIComponent(user.employeeId)}` : undefined}
                      secondary={
                        <>
                          {user.email}
                          {user.employeeId && (
                            <>
                              {' · '}
                              <Code>{user.employeeId}</Code>
                            </>
                          )}
                        </>
                      }
                    />
                  ),
                },
                { key: 'role', header: 'Role', render: (user) => <RoleName role={user.role}>{roleNames.get(user.role) ?? user.role}</RoleName> },
                {
                  key: 'status',
                  header: 'Status',
                  render: (user) =>
                    user.active ? (
                      <Badge tone="success">Active</Badge>
                    ) : (
                      <Badge tone="neutral">Inactive</Badge>
                    ),
                },
                {
                  key: 'actions',
                  header: 'Actions',
                  align: 'right',
                  render: (user) => {
                    if (user.id === currentUser?.id || (!canWrite && !canDelete)) return null;
                    const busy = pendingId === user.id;
                    return (
                      <RowMenu
                        label={`Actions for ${user.name}`}
                        disabled={busy}
                        items={rowActions(user)}
                      />
                    );
                  },
                },
              ];
              return <DataTable
                  columns={columns}
                  phone={{
                    icon: (user) => <Avatar name={user.name} />,
                    title: (user) => `${user.name}${user.id === currentUser?.id ? ' (you)' : ''}`,
                    detail: (user) => user.email,
                    value: (user) => <Badge tone={user.active ? 'success' : 'neutral'}>{user.active ? 'Active' : 'Inactive'}</Badge>,
                    note: (user) => roleNames.get(user.role) ?? user.role,
                    actions: rowActions,
                  }}
                  rows={users} getRowKey={(user) => user.id} caption="Users" isFaded={(user) => !user.active} />;
            }}
          </AsyncContent>
        </TableCard>

        <Card title="What each role can do" flush>
          <AsyncContent state={state} onRetry={reload} loadingLabel="Loading roles…">
            {({ roles }) => (
              <DataTable
                caption="Role permissions"
                phone={{
                  icon: () => <RecordsTile />,
                  title: (resource) => <span className={styles.resource}>{resource === 'ai' ? 'AI' : resource}</span>,
                  value: (resource) => {
                    const some = roles.filter((role) => role.permissions.some((p) => p.startsWith(`${resource}:`))).length;
                    return some === roles.length ? 'Every role' : `${some} of ${roles.length} roles`;
                  },
                }}
                compact
                rows={[...new Set(roles.flatMap((role) => role.permissions.map((p) => p.split(':')[0] as PermissionResource)))]}
                getRowKey={(resource) => resource}
                columns={[
                  { key: 'resource', header: 'Records', render: (resource) => <IdentityCell primary={<span className={styles.resource}>{resource === 'ai' ? 'AI' : resource}</span>} /> },
                  ...roles.map((role) => ({
                    key: role.id,
                    header: role.name,
                    render: (resource: PermissionResource) => <Allowed role={role} resource={resource} />,
                  })),
                ]}
              />
            )}
          </AsyncContent>
        </Card>
      </div>
    </>
  );
}
