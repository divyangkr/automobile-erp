import type { Metadata } from 'next';
import { NewPurchaseOrder } from '@/components/inventory/NewPurchaseOrder';
import { ProcurementView } from '@/components/inventory/ProcurementView';

export const metadata: Metadata = { title: 'New purchase order' };

/** Procurement, with the new-order box open over it. ?variantId=&quantity= start it with one line. */
export default async function Page({ searchParams }: { searchParams: Promise<{ variantId?: string; quantity?: string }> }) {
  const { variantId, quantity } = await searchParams;
  const start = variantId ? [{ variantId, quantity: Number(quantity) > 0 ? Number(quantity) : 1 }] : undefined;
  return (
    <>
      <ProcurementView />
      <NewPurchaseOrder start={start} />
    </>
  );
}
