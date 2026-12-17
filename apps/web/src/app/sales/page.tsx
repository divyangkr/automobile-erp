import type { Metadata } from 'next';
import { SalesOverview } from '@/components/sales/SalesOverview';

export const metadata: Metadata = { title: 'Sales' };

export default function SalesPage() {
  return <SalesOverview />;
}
