import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ReceivingView } from '@/components/inventory/ReceivingView';
import { LoadingState } from '@/components/ui/AsyncStates';

export const metadata: Metadata = { title: 'Receiving' };

export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <ReceivingView />
    </Suspense>
  );
}
