import type { Metadata } from 'next';
import { FinanceOverview } from '@/components/finance/FinanceOverview';

export const metadata: Metadata = { title: 'Finance' };

export default function Page() {
  return <FinanceOverview />;
}
