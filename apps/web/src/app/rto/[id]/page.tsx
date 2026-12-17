import type { Metadata } from 'next';
import { RegistrationDetail } from '@/components/registrations/RegistrationDetail';

export const metadata: Metadata = { title: 'Registration' };

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const [{ id }, { created }] = await Promise.all([params, searchParams]);
  return <RegistrationDetail key={id} id={decodeURIComponent(id)} created={created === '1'} />;
}
