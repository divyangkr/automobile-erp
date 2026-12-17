import type { Metadata } from 'next';
import { Suspense } from 'react';
import { StockList } from '@/components/inventory/StockList';
import { LoadingState } from '@/components/ui/AsyncStates';

export const metadata: Metadata = { title: 'Stock' };

export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <StockList />
    </Suspense>
  );
}
