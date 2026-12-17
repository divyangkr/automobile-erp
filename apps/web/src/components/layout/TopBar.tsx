'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { UserMenu } from '@/components/auth/UserMenu';
import { ChatLauncher } from '@/components/chat/ChatLauncher';
import { NewLead } from '@/components/crm/NewLead';
import { useAuth } from '@/lib/auth/AuthProvider';
import { config } from '@/lib/config';
import { usePhone } from '@/lib/hooks/usePhone';
import { NAV_ITEMS, findActiveNavItem } from '@/lib/navigation';
import { NotificationBell } from './NotificationBell';
import styles from './TopBar.module.css';

/**
 * The same bar on every page: brand on the left, the sections the role can open as tabs, the user on the right. On phones
 * the sections are in the BottomBar, and this bar names the current one.
 */
export function TopBar() {
  const pathname = usePathname();
  const active = findActiveNavItem(pathname);
  const { can } = useAuth();
  const phone = usePhone();
  const items = NAV_ITEMS.filter((item) => can(item.permission));
  const [newLead, setNewLead] = useState(false);

  return (
    <header className={styles.bar}>
      <div className={styles.inner}>
        <Link href="/dashboard" className={styles.brand} aria-label={`${config.dealershipName} ERP, dashboard`}>
          <span className={styles.logo} aria-hidden="true">
            DM
          </span>
          <span className={styles.brandName}>{config.dealershipName}</span>
        </Link>

        {phone ? (
          <p className={styles.section}>{active?.label ?? config.dealershipName}</p>
        ) : (
          <nav id="app-nav" className={styles.nav} aria-label="Main navigation">
            <ul>
              {items.map((item) => (
                <li key={item.key}>
                  <Link href={item.href} className={styles.tab} aria-current={active?.key === item.key ? 'page' : undefined}>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}

        <div className={styles.right}>
          {can('leads:write') && (
            <button type="button" className={styles.quickAdd} aria-label="New lead" title="New lead" onClick={() => setNewLead(true)}>
              <span aria-hidden="true">+</span>
              {!phone && ' Lead'}
            </button>
          )}
          {phone && <ChatLauncher inBar />}
          <NotificationBell />
          <UserMenu />
        </div>
        {newLead && <NewLead onClose={() => setNewLead(false)} />}
      </div>
    </header>
  );
}
