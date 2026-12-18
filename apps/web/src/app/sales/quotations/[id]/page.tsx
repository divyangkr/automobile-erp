import type { Metadata } from 'next';
import { QuotationDetail } from '@/components/sales/QuotationDetail';

export const metadata: Metadata = { title: 'Quotation' };

export default async function QuotationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string; send?: string }>;
}) {
  const [{ id }, { created, send }] = await Promise.all([params, searchParams]);
  return <QuotationDetail key={id} id={decodeURIComponent(id)} created={created === '1'} unsent={send === '1'} />;
}
