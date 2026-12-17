'use client';

import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import type { EmployeeStatus, EmployeeView } from '@erp/shared-types';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Button } from '@/components/ui/Button';
import { Avatar, Code, DataTable, IdentityCell, type Column } from '@/components/ui/DataTable';
import { TextField } from '@/components/ui/FormField';
import { TableCard } from '@/components/ui/TableCard';
import { listEmployees } from '@/lib/api/employees';
import { useAuth } from '@/lib/auth/AuthProvider';
import { formatShortDate } from '@/lib/format';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { useDebouncedValue } from '@/lib/hooks/useDebouncedValue';
import { EmployeeStatusBadge, employeeHref, useDepartmentOptions } from './shared';
import records from '@/components/ui/Records.module.css';
import { ComboField } from '@/components/ui/ComboField';
import { FilterBar } from '@/components/ui/FilterBar';
import { NewEmployee } from './NewEmployee';
import type { PhoneRow } from '@/components/ui/PhoneList';
import { largestParts } from '@/components/ui/SummaryCard';

const STATUS_OPTIONS = [
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
];

const COLUMNS: Column<EmployeeView>[] = [
  {
    key: 'employee',
    header: 'Employee',
    render: (e) => (
      <IdentityCell
        icon={<Avatar name={e.fullName} />}
        primary={e.fullName}
        href={employeeHref(e.id)}
        secondary={
          <>
            <Code>{e.id}</Code> · {e.designation}
          </>
        }
      />
    ),
  },
  { key: 'department', header: 'Department', render: (e) => e.departmentName },
  {
    key: 'contact',
    header: 'Contact',
    render: (e) => (
      <div className={records.nameCell}>
        <span>{e.phone}</span>
        <span className={records.secondary}>{e.email}</span>
      </div>
    ),
  },
  { key: 'joined', header: 'Joined', render: (e) => formatShortDate(e.joinedOn) },
  {
    key: 'access',
    header: 'App access',
    render: (e) =>
      e.account ? (
        <div className={records.nameCell}>
          <span>{e.account.roleName}</span>
          <span className={records.secondary}>{e.account.active ? 'Can sign in' : 'Disabled'}</span>
        </div>
      ) : (
        <span className={records.muted}>None</span>
      ),
  },
  { key: 'status', header: 'Status', render: (e) => <EmployeeStatusBadge status={e.status} /> },
];

const PHONE: PhoneRow<EmployeeView> = {
  icon: (e) => <Avatar name={e.fullName} />,
  title: (e) => e.fullName,
  detail: (e) => `${e.designation} · ${e.departmentName}`,
  value: (e) => <EmployeeStatusBadge status={e.status} />,
  note: (e) => (e.account?.active ? e.account.roleName : 'No app access'),
  href: (e) => employeeHref(e.id),
};

/** The staff directory with search and filters. ?departmentId= and ?status= preset the filters. */
export function EmployeesList() {
  const { can } = useAuth();
  const [creating, setCreating] = useState(false);
  const params = useSearchParams();
  const departments = useDepartmentOptions();
  const [search, setSearch] = useState(params.get('search') ?? '');
  const [departmentId, setDepartmentId] = useState(params.get('departmentId') ?? '');
  const [status, setStatus] = useState(params.get('status') ?? 'active');
  const debouncedSearch = useDebouncedValue(search.trim());

  const { state: query, reload } = useApiQuery(
    (signal) =>
      listEmployees(
        { search: debouncedSearch || undefined, departmentId: departmentId || undefined, status: (status as EmployeeStatus) || undefined },
        signal,
      ),
    [debouncedSearch, departmentId, status],
  );

  const filtered = Boolean(search || departmentId || status !== 'active');
  const clear = () => {
    setSearch('');
    setDepartmentId('');
    setStatus('active');
  };

  return (
    <>
      {creating && <NewEmployee onClose={() => setCreating(false)} />}
      <div className={records.stack}>
        <TableCard
          page
          title="Employees"
          count={query.status === 'success' ? query.data.length : undefined}
          one="employee"
          summary={query.status === 'success' ? { parts: largestParts(query.data, (e) => e.departmentName, undefined, { keep: 3 }) } : undefined}
          filters={
            <FilterBar active={filtered} onClear={clear} what="employees" usual="active">
              <TextField
                label="Search"
                type="search"
                placeholder="Name, employee ID, designation, phone or email"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <ComboField label="Department" placeholder="All departments" options={departments} value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} />
              <ComboField label="Status" placeholder="Active and inactive" options={STATUS_OPTIONS} value={status} onChange={(e) => setStatus(e.target.value)} />
            </FilterBar>
          }
          action={can('employees:write') ? <Button variant="add" onClick={() => setCreating(true)}>Add employee</Button> : undefined}
        >
          <AsyncContent
            state={query}
            onRetry={reload}
            loadingLabel="Loading employees…"
            isEmpty={(rows) => rows.length === 0}
            empty={
              <EmptyState onClear={filtered ? clear : undefined} art={filtered ? 'search' : 'people'} title={filtered ? 'No employees match these filters' : 'No employees yet'}>
                {filtered ? 'Try a different search, or clear the filters.' : can('employees:write') ? 'Add one with "Add employee".' : undefined}
              </EmptyState>
            }
          >
            {(rows) => <DataTable columns={COLUMNS} phone={PHONE} rows={rows} getRowKey={(e) => e.id} caption="Employees" isFaded={(e) => e.status === 'inactive'} />}
          </AsyncContent>
        </TableCard>
      </div>
    </>
  );
}
