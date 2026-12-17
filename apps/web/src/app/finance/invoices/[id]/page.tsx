import type { Metadata } from 'next';
import { InvoiceDetail } from '@/components/finance/InvoiceDetail';

export const metadata: Metadata = { title: 'Invoice' };

export default async function InvoicePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const [{ id }, { created }] = await Promise.all([params, searchParams]);
  return <InvoiceDetail key={id} id={decodeURIComponent(id)} created={created === '1'} />;
}
