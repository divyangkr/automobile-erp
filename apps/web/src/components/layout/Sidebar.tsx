'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/auth/AuthProvider';
import { config } from '@/lib/config';
import { NAV_ITEMS, findActiveNavItem } from '@/lib/navigation';
import { UserMenu } from '@/components/auth/UserMenu';
import { NavIcon } from './NavIcon';
import { NotificationBell } from './NotificationBell';
import styles from './Sidebar.module.css';

/** Wide screens: the brand, the sections the role can open and the signed-in user, fixed down the left-hand side. Hidden below 1100 px. */
export function Sidebar() {
  const pathname = usePathname();
  const active = findActiveNavItem(pathname);
  const { can } = useAuth();
  const items = NAV_ITEMS.filter((item) => can(item.permission));

  return (
    <aside className={styles.sidebar}>
      <div className={styles.head}>
        <Link href="/dashboard" className={styles.brand} aria-label={`${config.dealershipName} ERP, dashboard`}>
          <span className={styles.logo} aria-hidden="true">
            DM
          </span>
          <span className={styles.brandName}>{config.dealershipName}</span>
        </Link>
        <NotificationBell dark />
      </div>
      <nav aria-label="Main navigation">
        <ul className={styles.list}>
          {items.map((item) => (
            <li key={item.key}>
              <Link href={item.href} className={styles.item} aria-current={active?.key === item.key ? 'page' : undefined}>
                <NavIcon name={item.key} />
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className={styles.user}>
        <UserMenu inSidebar />
      </div>
    </aside>
  );
}
