'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSwipeStrip } from '@/lib/hooks/useSwipeStrip';
import styles from './SubNav.module.css';

export interface SubNavItem {
  href: string;
  label: string;
}

/** A module's sub-navigation. The first item is the module root: active when no other tab is, so records under it keep it lit. On phones: chips that swipe sideways. */
export function SubNav({ label, items }: { label: string; items: readonly SubNavItem[] }) {
  const pathname = usePathname();
  const strip = useSwipeStrip<HTMLElement>(pathname);
  const root = items[0]?.href;
  const within = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const other = items.some((item) => item.href !== root && within(item.href));
  const active = (href: string) => within(href) && (href !== root || !other);
  return (
    <nav ref={strip} className={styles.nav} data-swipe aria-label={label}>
      {items.map((item) => (
        <Link key={item.href} href={item.href} className={styles.item} aria-current={active(item.href) ? 'page' : undefined}>
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
