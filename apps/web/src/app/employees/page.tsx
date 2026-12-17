import type { Metadata } from 'next';
import { Suspense } from 'react';
import { EmployeesList } from '@/components/employees/EmployeesList';
import { LoadingState } from '@/components/ui/AsyncStates';

export const metadata: Metadata = { title: 'Employees' };

export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <EmployeesList />
    </Suspense>
  );
}
