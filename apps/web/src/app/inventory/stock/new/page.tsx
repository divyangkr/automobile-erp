import type { Metadata } from 'next';
import { Suspense } from 'react';
import { StockList } from '@/components/inventory/StockList';
import { NewVehicle } from '@/components/inventory/NewVehicle';
import { LoadingState } from '@/components/ui/AsyncStates';

export const metadata: Metadata = { title: 'Add incoming vehicle' };

/** The list, with the "Add incoming vehicle" box open over it (closing it goes back to the list). */
export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <StockList />
      <NewVehicle />
    </Suspense>
  );
}
