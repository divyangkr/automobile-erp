import type { Metadata } from 'next';
import { ForecastView } from '@/components/finance/ForecastView';

export const metadata: Metadata = { title: 'Forecast' };

export default function Page() {
  return <ForecastView />;
}
