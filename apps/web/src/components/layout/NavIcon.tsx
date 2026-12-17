import type { ReactNode } from 'react';
import type { ErpModuleKey } from '@erp/shared-types';

/** Line drawings on a 24 × 24 grid, above each section's name in the bottom bar. */
const ICONS: Record<ErpModuleKey | 'more', ReactNode> = {
  dashboard: <path d="M4.5 4h5v5.5h-5zM14.5 4h5v5.5h-5zM4.5 14.5h5V20h-5zM14.5 14.5h5V20h-5z" />,
  // Speech bubble with lines: enquiries
  crm: <path d="M5 4.5h14A1.5 1.5 0 0120.5 6v9a1.5 1.5 0 01-1.5 1.5h-7L7.5 20v-3.5H5A1.5 1.5 0 013.5 15V6A1.5 1.5 0 015 4.500zM8 9h8M8 12.500h5" />,
  // Receipt
  sales: <path d="M5.5 3.500h13v17l-2.2-1.7-2.1 1.7-2.2-1.7-2.2 1.7-2.1-1.7-2.2 1.700zM9 8h6M9 12h6" />,
  // Number plate
  rto: <path d="M3.5 7h17a1 1 0 011 1v8a1 1 0 01-1 1h-17a1 1 0 01-1-1V8a1 1 0 011-1zM6.5 12h3M11.5 12h6M6 9.5h.01M18 9.5h.01" />,
  // Car from the front
  inventory: <path d="M4 12.500l1.8-5.600A2 2 0 017.7 5.500h8.600a2 2 0 011.9 1.400l1.8 5.600M4 12.500h16a1 1 0 011 1V18H3v-4.500a1 1 0 011-1zM5 18v2M19 18v2M6.5 15.200h1.800M15.7 15.200h1.8" />,
  finance: <path d="M7 4.500h10M7 9h10M7 4.500h2.500c6 0 6 9 0 9H7l8 6.5" />,
  employees: <path d="M9 11.500a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 19.500c0-3.3 2.6-5.5 6.5-5.500s6.5 2.2 6.5 5.500M15.5 4.800a3.5 3.5 0 010 6.400M17.5 14.300c2.5.7 4 2.6 4 5.2" />,
  // Shield
  admin: <path d="M12 3.500l7.5 2.600v5.700c0 4.5-3 7.5-7.5 9.2-4.5-1.7-7.5-4.7-7.5-9.200V6.100zM8.8 12l2.3 2.3 4.2-4.4" />,
  more: <path d="M5.5 12h.01M12 12h.01M18.5 12h.01" strokeWidth="3.5" />,
};

export function NavIcon({ name }: { name: ErpModuleKey | 'more' }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {ICONS[name]}
    </svg>
  );
}
