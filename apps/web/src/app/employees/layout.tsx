import type { ReactNode } from 'react';
import { EmployeesNav } from '@/components/employees/EmployeesNav';

export default function EmployeesLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <EmployeesNav />
      {children}
    </>
  );
}
