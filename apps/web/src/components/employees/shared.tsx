'use client';

import type { AttendanceStatus, EmployeeStatus } from '@erp/shared-types';
import { Badge } from '@/components/ui/Badge';
import { listDepartments } from '@/lib/api/employees';
import { ATTENDANCE_STATUS, EMPLOYEE_STATUS } from '@/lib/employees/labels';
import { useApiQuery } from '@/lib/hooks/useApiQuery';

export function EmployeeStatusBadge({ status }: { status: EmployeeStatus }) {
  return (
    <Badge tone={EMPLOYEE_STATUS[status].tone}>
      {EMPLOYEE_STATUS[status].label}
    </Badge>
  );
}

export function AttendanceBadge({ status }: { status: AttendanceStatus }) {
  return <Badge tone={ATTENDANCE_STATUS[status].tone}>{ATTENDANCE_STATUS[status].label}</Badge>;
}

export const employeeHref = (id: string) => `/employees/${encodeURIComponent(id)}`;

/** Departments for pickers and filters. Empty until loaded. */
export function useDepartmentOptions(): { value: string; label: string }[] {
  const { state } = useApiQuery(listDepartments);
  return state.status === 'success' ? state.data.map((d) => ({ value: d.id, label: d.name })) : [];
}
