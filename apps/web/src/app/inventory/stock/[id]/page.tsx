import type { Metadata } from 'next';
import { VehicleDetail } from '@/components/inventory/VehicleDetail';

export const metadata: Metadata = { title: 'Vehicle' };

export default async function VehiclePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const [{ id }, { created }] = await Promise.all([params, searchParams]);
  return <VehicleDetail key={id} id={decodeURIComponent(id)} created={created === '1'} />;
}
