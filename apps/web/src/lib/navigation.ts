import type { ErpModuleKey, Permission } from '@erp/shared-types';

export interface NavItem {
  key: ErpModuleKey;
  label: string;
  href: `/${string}`;
  /** Needed to see the item and open its pages. None means any signed-in user. */
  permission?: Permission;
}

/** Sidebar order. Icons are mapped by key in the Sidebar component. */
export const NAV_ITEMS: readonly NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', href: '/dashboard' },
  { key: 'crm', label: 'CRM', href: '/crm', permission: 'leads:read' },
  { key: 'sales', label: 'Sales', href: '/sales', permission: 'bookings:read' },
  { key: 'rto', label: 'RTO', href: '/rto', permission: 'bookings:read' },
  { key: 'inventory', label: 'Inventory', href: '/inventory', permission: 'vehicles:read' },
  { key: 'finance', label: 'Finance', href: '/finance', permission: 'invoices:read' },
  { key: 'employees', label: 'Employees', href: '/employees', permission: 'employees:read' },
  { key: 'admin', label: 'Users & roles', href: '/admin/users', permission: 'users:read' },
];

/** The nav item that owns a pathname (exact match or a sub-route). */
export function findActiveNavItem(pathname: string): NavItem | undefined {
  return NAV_ITEMS.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));
}
