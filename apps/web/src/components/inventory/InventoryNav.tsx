'use client';

import { SubNav } from '@/components/ui/SubNav';

const ITEMS = [
  { href: '/inventory', label: 'Overview' },
  { href: '/inventory/stock', label: 'Stock' },
  { href: '/inventory/procurement', label: 'Procurement' },
  { href: '/inventory/receiving', label: 'Receiving' },
  { href: '/inventory/catalogue', label: 'Catalogue' },
] as const;

/** Sub-navigation shown on every Inventory page. */
export function InventoryNav() {
  return <SubNav label="Inventory" items={ITEMS} />;
}
