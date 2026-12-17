import type { ReactNode } from 'react';
import { FinanceNav } from '@/components/finance/FinanceNav';

export default function FinanceLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <FinanceNav />
      {children}
    </>
  );
}
