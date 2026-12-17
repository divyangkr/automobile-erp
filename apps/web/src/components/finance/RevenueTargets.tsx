import type { MonthTarget, MonthTargets } from '@erp/shared-types';
import { TRACK } from '@/components/charts/palette';
import { TARGET_STATUS } from '@/components/charts/TargetMeter';
import { Badge } from '@/components/ui/Badge';
import { formatInr } from '@/lib/format';
import { paceOf } from '@/lib/targets';
import styles from './RevenueTargets.module.css';

/** The month's revenue against target: the total as the headline, then one line for each source. */
export function RevenueTargets({ month }: { month: MonthTargets }) {
  const { total } = month;
  if (!total) return null;
  const left = total.target - total.actual;
  return (
    <div className={styles.root}>
      <div className={styles.total}>
        <div className={styles.head}>
          <span className={styles.name}>{total.label}</span>
          <Badge tone={TARGET_STATUS[total.status].tone}>{TARGET_STATUS[total.status].label}</Badge>
        </div>
        <p className={styles.figure}>
          <strong>{formatInr(total.actual)}</strong> of {formatInr(total.target)}
        </p>
        <Bar target={total} month={month} />
        <p className={styles.note}>
          <span>
            {percentOf(total)}% reached{left > 0 && ` · ${formatInr(left)} to go`}
          </span>
          <span>
            <span className={styles.tick} aria-hidden="true" /> {month.pacePercent}% expected by today
          </span>
        </p>
      </div>
      <ul className={styles.rows}>
        {month.targets
          .filter((t) => t.kind === 'money')
          .map((t) => (
            <li key={t.id} className={styles.row}>
              <span className={styles.name}>
                {t.label.replace(' revenue', '')}
                {t.sample && <span className={styles.sample}>sample</span>}
              </span>
              <Bar target={t} month={month} />
              <span className={styles.amount}>
                <strong>{formatInr(t.actual)}</strong> of {formatInr(t.target)}
              </span>
              <span className={styles.percent}>{percentOf(t)}%</span>
              <span className={styles.status}>
                <Badge tone={TARGET_STATUS[t.status].tone}>{TARGET_STATUS[t.status].label}</Badge>
              </span>
            </li>
          ))}
      </ul>
    </div>
  );
}

const percentOf = (t: MonthTarget) => (t.target > 0 ? Math.round((t.actual / t.target) * 100) : 0);

/** Filled to the share reached, with a mark where the month's pace should be by today. */
function Bar({ target: t, month }: { target: MonthTarget; month: MonthTargets }) {
  const pace = paceOf(month);
  return (
    <span className={styles.bar} style={{ background: TRACK }} role="img" aria-label={`${t.label}: ${percentOf(t)}% of target. ${pace.label}: ${pace.percent}%.`}>
      <span className={styles.fill} style={{ width: `${Math.min(percentOf(t), 100)}%` }} />
      <span className={styles.pace} style={{ left: `${pace.percent}%` }} />
    </span>
  );
}
