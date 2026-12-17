import type { Metadata } from 'next';
import { PurchaseOrderDetail } from '@/components/inventory/PurchaseOrderDetail';

export const metadata: Metadata = { title: 'Purchase order' };

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const [{ id }, { created }] = await Promise.all([params, searchParams]);
  return <PurchaseOrderDetail key={id} id={decodeURIComponent(id)} created={created === '1'} />;
}
