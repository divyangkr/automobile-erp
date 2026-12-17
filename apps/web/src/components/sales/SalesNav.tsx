'use client';

import { SubNav } from '@/components/ui/SubNav';

const ITEMS = [
  { href: '/sales', label: 'Overview' },
  { href: '/sales/quotations', label: 'Quotations' },
  { href: '/sales/bookings', label: 'Bookings' },
  { href: '/sales/deliveries', label: 'Deliveries' },
] as const;

/** Sub-navigation shown on every Sales page. */
export function SalesNav() {
  return <SubNav label="Sales" items={ITEMS} />;
}
