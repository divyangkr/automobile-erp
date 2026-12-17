'use client';

import { SubNav } from '@/components/ui/SubNav';

const ITEMS = [{ href: '/rto', label: 'Registrations' }] as const;

/** Sub-navigation shown on every RTO page. */
export function RtoNav() {
  return <SubNav label="RTO" items={ITEMS} />;
}
