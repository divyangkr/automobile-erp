'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { useAuth } from '@/lib/auth/AuthProvider';
import { NAV_ITEMS, findActiveNavItem } from '@/lib/navigation';
import { NavIcon } from './NavIcon';
import styles from './BottomBar.module.css';

/** Sections in the bar itself; any others are under "More". */
const SHOWN = 4;

/** Phones: the sections the role can open, at the bottom of the screen. */
export function BottomBar() {
  const pathname = usePathname();
  const active = findActiveNavItem(pathname);
  const { can } = useAuth();
  const [open, setOpen] = useState(false);

  useEffect(() => setOpen(false), [pathname]);

  const items = NAV_ITEMS.filter((item) => can(item.permission));
  const shown = items.slice(0, SHOWN);
  const more = items.slice(SHOWN);
  const inMore = more.some((item) => item.key === active?.key);

  return (
    <>
      <nav className={styles.bar} aria-label="Main navigation">
        {shown.map((item) => (
          <Link key={item.key} href={item.href} className={styles.item} aria-current={active?.key === item.key ? 'page' : undefined}>
            <NavIcon name={item.key} />
            {item.label}
          </Link>
        ))}
        {more.length > 0 && (
          <button type="button" className={styles.item} data-current={inMore || undefined} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
            <NavIcon name="more" />
            More
          </button>
        )}
      </nav>
      {open && (
        <Modal sheet title="More sections" onClose={() => setOpen(false)}>
          <ul className={styles.more}>
            {more.map((item) => (
              <li key={item.key}>
                <Link href={item.href} className={styles.moreItem} aria-current={active?.key === item.key ? 'page' : undefined} onClick={() => setOpen(false)}>
                  <NavIcon name={item.key} />
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </Modal>
      )}
    </>
  );
}
