import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CatalogueList } from '@/components/inventory/CatalogueList';
import { NewVariant } from '@/components/inventory/NewVariant';
import { LoadingState } from '@/components/ui/AsyncStates';

export const metadata: Metadata = { title: 'Add variant' };

/** The list, with the "Add variant" box open over it (closing it goes back to the list). */
export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <CatalogueList />
      <NewVariant />
    </Suspense>
  );
}
