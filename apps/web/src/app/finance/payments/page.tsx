import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PaymentsList } from '@/components/finance/PaymentsList';
import { LoadingState } from '@/components/ui/AsyncStates';

export const metadata: Metadata = { title: 'Payments' };

export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <PaymentsList />
    </Suspense>
  );
}
