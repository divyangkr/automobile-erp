'use client';

import Link from 'next/link';
import type { BookingJourney, BookingView, JourneyStage } from '@erp/shared-types';
import { formatNumber, plural } from '@/lib/format';
import { CarIcon } from './CarIcon';
import styles from './Graphics.module.css';

type OnRoad = BookingView & { journey: BookingJourney };

const STAGES: { stage: JourneyStage; label: string; href: string }[] = [
  { stage: 'booked', label: 'Booked', href: '/sales/bookings?status=confirmed' },
  { stage: 'allocated', label: 'Allocated', href: '/sales/bookings?status=allocated' },
  { stage: 'invoiced', label: 'Invoiced', href: '/sales/bookings?status=allocated' },
  { stage: 'delivered', label: 'Delivered', href: '/sales/bookings?status=completed' },
];

/**
 * The delivery pipeline: a row of arrows that deepen towards delivery, each with its stage and number of bookings.
 * Overdue bookings are counted in red below. Delivered is green and counts this month only.
 */
export function DeliveryRoad({ bookings, today }: { bookings: BookingView[]; today: string }) {
  const onRoad = bookings.filter(
    (b): b is OnRoad => b.journey !== undefined && (b.journey.stage !== 'delivered' || b.journey.since.slice(0, 7) === today.slice(0, 7)),
  );
  const stages = STAGES.map((s) => {
    const all = onRoad.filter((b) => b.journey.stage === s.stage);
    return { ...s, count: all.length, late: all.filter((b) => b.journey.daysLate > 0).length };
  });

  return (
    <ol className={styles.pipeline}>
      {stages.map((s) => (
        <li key={s.stage} className={styles.pipelineStep}>
          <Link
            href={s.href}
            className={styles.pipelineLink}
            aria-label={`${s.label}${s.stage === 'delivered' ? ' this month' : ''}: ${plural(s.count, 'booking')}${s.late ? `, ${formatNumber(s.late)} late` : ''}`}
          >
            <span className={styles.pipelineArrow} data-stage={s.stage}>
              <span className={styles.pipelineLabel}>{s.label}</span>
              <span className={styles.pipelineCount}>
                {formatNumber(s.count)}
                <span className={styles.pipelineCar}>
                  <CarIcon body="suv" colour="currentColor" width={38} />
                </span>
              </span>
            </span>
            <span className={s.late ? styles.pipelineLate : styles.pipelineNote}>
              {s.late ? `${formatNumber(s.late)} late` : s.stage === 'delivered' ? 'This month' : s.count > 0 ? 'On time' : 'None'}
            </span>
          </Link>
        </li>
      ))}
    </ol>
  );
}
