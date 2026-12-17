import type { ReactNode } from 'react';
import { RtoNav } from '@/components/registrations/RtoNav';

export default function RtoLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <RtoNav />
      {children}
    </>
  );
}
