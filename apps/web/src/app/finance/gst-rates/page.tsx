import type { Metadata } from 'next';
import { GstRatesView } from '@/components/finance/GstRatesView';

export const metadata: Metadata = { title: 'GST rates' };

export default function Page() {
  return <GstRatesView />;
}
