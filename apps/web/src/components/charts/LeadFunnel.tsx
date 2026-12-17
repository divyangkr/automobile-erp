'use client';

import Link from 'next/link';
import type { LeadStatus } from '@erp/shared-types';
import { formatNumber, plural } from '@/lib/format';
import { STATUS } from './palette';
import { TipBody, useChartTooltip } from './Tooltip';
import styles from './Graphics.module.css';

/**
 * Enquiry to customer. Each slice counts the leads that got at least that far (a converted lead passed every stage).
 * A lost lead's last stage is not recorded, so lost leads count only as enquiries.
 */
export function LeadFunnel({ byStatus: s }: { byStatus: Record<LeadStatus, number> }) {
  const tip = useChartTooltip();
  const all = s.new + s.contacted + s.interested + s.converted + s.lost;
  const stages = [
    { key: 'all', label: 'Enquiries', reached: all, here: `${s.new} new`, href: '/crm/leads', colour: '#84b9f3' },
    {
      key: 'contacted',
      label: 'Contacted',
      reached: s.contacted + s.interested + s.converted,
      here: `${s.contacted} here now`,
      href: '/crm/leads?status=contacted',
      colour: '#5299e8',
    },
    { key: 'interested', label: 'Interested', reached: s.interested + s.converted, here: `${s.interested} here now`, href: '/crm/leads?status=interested', colour: '#257de0' },
    {
      key: 'converted',
      label: 'Confirmed',
      reached: s.converted,
      here: `${all > 0 ? Math.round((s.converted / all) * 100) : 0}% of enquiries`,
      href: '/crm/customers',
      colour: STATUS.good,
    },
  ];
  const width = (n: number) => (n > 0 ? Math.max((n / all) * 100, 4) : 1);

  return (
    <div className={styles.funnelWrap} ref={tip.ref}>
      <ol className={styles.funnel} aria-label="Leads from enquiry to customer">
        {stages.map((stage, i) => {
          const before = stages[i - 1];
          const top = width(stage.reached);
          const bottom = width(stages[i + 1]?.reached ?? stage.reached);
          const kept = before && before.reached > 0 ? Math.round((stage.reached / before.reached) * 100) : undefined;
          return (
            <li key={stage.key}>
              <Link
                href={stage.href}
                className={styles.slice}
                {...tip.bind(
                  <TipBody
                    title={stage.label}
                    lines={[
                      { label: 'Reached this stage', value: plural(stage.reached, 'lead'), colour: stage.colour },
                      ...(kept === undefined ? [] : [{ label: `Of those ${i === 1 ? 'who enquired' : before.label.toLowerCase()}`, value: `${kept}%` }]),
                    ]}
                  />,
                )}
              >
                <span className={styles.sliceLabel}>
                  {stage.label}
                  <span className={styles.wait}>{stage.here}</span>
                </span>
                <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
                  <polygon points={`${50 - top / 2},0 ${50 + top / 2},0 ${50 + bottom / 2},40 ${50 - bottom / 2},40`} fill={stage.colour} />
                </svg>
                <strong className={styles.sliceValue}>{formatNumber(stage.reached)}</strong>
              </Link>
            </li>
          );
        })}
      </ol>
      {s.lost > 0 && (
        <Link href="/crm/leads?status=lost" className={styles.lost}>
          {plural(s.lost, 'lead')} lost along the way
        </Link>
      )}
      {tip.node}
    </div>
  );
}
