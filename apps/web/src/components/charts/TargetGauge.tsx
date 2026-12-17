'use client';

import type { TargetStatus } from '@erp/shared-types';
import { Badge } from '@/components/ui/Badge';
import { formatInr } from '@/lib/format';
import type { Pace } from '@/lib/targets';
import { NEUTRAL } from './palette';
import { TARGET_STATUS } from './TargetMeter';
import { TipBody, useChartTooltip } from './Tooltip';
import styles from './Graphics.module.css';

const ARC = 'M12 60A48 48 0 0 1 108 60';

interface TargetGaugeProps {
  label: string;
  actual: number;
  target: number;
  status: TargetStatus;
  pace: Pace;
  colour: string;
}

/** A small half-dial for money against a monthly target, with a tick where the pace should be by today. */
export function TargetGauge({ label, actual, target, status, pace, colour }: TargetGaugeProps) {
  const tip = useChartTooltip();
  const share = target > 0 ? Math.min(actual / target, 1) : 0;
  const percent = target > 0 ? Math.round((actual / target) * 100) : 0;
  const content = (
    <TipBody
      title={label}
      lines={[
        { label: 'Earned', value: `${formatInr(actual)} · ${percent}%`, colour },
        { label: 'Target', value: formatInr(target), colour: NEUTRAL },
        { label: pace.label, value: `${pace.percent}%` },
      ]}
    />
  );

  return (
    <div className={styles.targetGauge} ref={tip.ref}>
      <svg viewBox="0 0 120 66" role="img" aria-label={`${label}: ${formatInr(actual)} of ${formatInr(target)}, ${percent}% of target. ${pace.label}: ${pace.percent}%.`}>
        <path d={ARC} className={styles.gaugeArc} stroke={NEUTRAL} {...tip.bind(content)} />
        {share > 0 && <path d={ARC} className={styles.gaugeArc} stroke={colour} pathLength={100} strokeDasharray={`${share * 100} 200`} {...tip.bind(content)} />}
        <line x1="2" x2="20" y1="60" y2="60" stroke="#101828" strokeWidth="2" strokeLinecap="round" transform={`rotate(${(pace.percent / 100) * 180} 60 60)`} pointerEvents="none" />
        <text x="60" y="58" textAnchor="middle" className={styles.gaugeValue}>
          {percent}%
        </text>
      </svg>
      <div className={styles.targetGaugeSide}>
        <p className={styles.gaugeFigures}>
          <strong>{formatInr(actual)}</strong> of {formatInr(target)}
        </p>
        <Badge tone={TARGET_STATUS[status].tone}>{TARGET_STATUS[status].label}</Badge>
      </div>
      {tip.node}
    </div>
  );
}
