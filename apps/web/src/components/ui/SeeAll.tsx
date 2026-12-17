import Link from 'next/link';
import { formatNumber } from '@/lib/format';
import styles from './Card.module.css';

/** A card's header control that opens the full list: "See all 8 →", or another page ("Open booking →"). */
export function SeeAll({ href, count, label = 'See all' }: { href: string; count?: number; label?: string }) {
  return (
    <Link href={href} className={styles.seeAll}>
      {label}
      {count !== undefined ? ` ${formatNumber(count)}` : ''} →
    </Link>
  );
}
