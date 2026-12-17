import type { Metadata } from 'next';
import { VariantDetail } from '@/components/inventory/VariantDetail';

export const metadata: Metadata = { title: 'Variant' };

export default async function VariantPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const [{ id }, { created }] = await Promise.all([params, searchParams]);
  return <VariantDetail key={id} id={decodeURIComponent(id)} created={created === '1'} />;
}
