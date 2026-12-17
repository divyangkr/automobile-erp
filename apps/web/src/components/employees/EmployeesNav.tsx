'use client';

import { SubNav } from '@/components/ui/SubNav';

const ITEMS = [
  { href: '/employees', label: 'Directory' },
  { href: '/employees/attendance', label: 'Attendance' },
  { href: '/employees/departments', label: 'Departments' },
] as const;

/** Sub-navigation shown on every Employees page. */
export function EmployeesNav() {
  return <SubNav label="Employees" items={ITEMS} />;
}
