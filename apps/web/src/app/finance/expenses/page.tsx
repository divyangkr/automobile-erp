import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ExpensesView } from '@/components/finance/ExpensesView';
import { LoadingState } from '@/components/ui/AsyncStates';

export const metadata: Metadata = { title: 'Expenses' };

export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <ExpensesView />
    </Suspense>
  );
}
