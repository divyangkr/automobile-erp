import type { Metadata } from 'next';
import { Suspense } from 'react';
import { EmployeesList } from '@/components/employees/EmployeesList';
import { NewEmployee } from '@/components/employees/NewEmployee';
import { LoadingState } from '@/components/ui/AsyncStates';

export const metadata: Metadata = { title: 'New employee' };

/** The list, with the "New employee" box open over it (closing it goes back to the list). */
export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <EmployeesList />
      <NewEmployee />
    </Suspense>
  );
}
