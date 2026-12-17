import type { AttendanceStatus, EmployeeStatus, RoleKey } from '@erp/shared-types';
import type { BadgeTone } from '@/components/ui/Badge';

/** Display labels and badge colours for Employees values. */

export const EMPLOYEE_STATUS: Record<EmployeeStatus, { label: string; tone: BadgeTone }> = {
  active: { label: 'Active', tone: 'success' },
  inactive: { label: 'Inactive', tone: 'neutral' },
};

export const ATTENDANCE_STATUS: Record<AttendanceStatus, { label: string; tone: BadgeTone }> = {
  present: { label: 'Present', tone: 'success' },
  absent: { label: 'Absent', tone: 'warning' },
  leave: { label: 'Leave', tone: 'info' },
};

/** The role usually given to each seeded department, offered first when giving access. */
export const SUGGESTED_ROLE: Record<string, RoleKey> = {
  Sales: 'sales_executive',
  Accounts: 'accounts_executive',
  Inventory: 'inventory_manager',
};
