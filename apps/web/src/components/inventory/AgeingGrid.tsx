import type { AgeingBucket } from '@erp/shared-types';
import { formatNumber } from '@/lib/format';
import styles from './AgeingGrid.module.css';

type Tone = 'fresh' | 'normal' | 'ageing' | 'old';

/** Colour per bucket: teal when fresh, amber past the alert age, orange for the oldest. */
function toneOf(bucket: AgeingBucket, alertDays: number, last: boolean): Tone {
  if (bucket.count === 0) return 'normal';
  if (last) return 'old';
  if (bucket.fromDays > alertDays) return 'ageing';
  return bucket.fromDays === 0 ? 'fresh' : 'normal';
}

/** Stock ageing as a two-by-two grid: count, share of yard stock, and a bar for each bucket. */
export function AgeingGrid({ buckets, alertDays }: { buckets: AgeingBucket[]; alertDays: number }) {
  const total = buckets.reduce((sum, b) => sum + b.count, 0);
  return (
    <ul className={styles.grid} aria-label="Vehicles by days in the yard">
      {buckets.map((bucket, index) => {
        const share = total > 0 ? Math.round((bucket.count / total) * 100) : 0;
        return (
          <li key={bucket.label} className={`${styles.tile} ${styles[toneOf(bucket, alertDays, index === buckets.length - 1)]}`}>
            <span className={styles.label}>{bucket.label}</span>
            <span className={styles.count}>
              {formatNumber(bucket.count)}
              <span className={styles.unit}>{bucket.count === 1 ? ' vehicle' : ' vehicles'}</span>
            </span>
            <span className={styles.bar} aria-hidden="true">
              <span className={styles.fill} style={{ width: `${share}%` }} />
            </span>
            <span className={styles.share}>{total > 0 ? `${share}% of yard stock` : 'No vehicles in the yard'}</span>
          </li>
        );
      })}
    </ul>
  );
}
