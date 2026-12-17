import type { ReactNode } from 'react';
import styles from './Graphics.module.css';

export interface JourneyStep {
  label: string;
  /** Date or short fact under the label. */
  note?: string;
  done: boolean;
}

/** A small marker on the road between stops, e.g. a follow-up. Its text shows on hover or focus. */
export interface JourneyMarker {
  key: string;
  /** 0 = the first stop, 1 = the last. */
  position: number;
  text: string;
  tone: 'done' | 'due' | 'late';
}

interface JourneyTrackProps {
  label: string;
  steps: JourneyStep[];
  /** Sits on the last step reached: a car or a person. */
  marker: ReactNode;
  /** Says how late the next step is, and turns its stop red. */
  late?: string;
  markers?: JourneyMarker[];
  /** How far the filled road goes (0 to 1) when it should pass the last step reached, e.g. up to a done marker. */
  progress?: number;
}

/** One record's own road: the stops it has passed, where it is now and what is next. */
export function JourneyTrack({ label, steps, marker, late, markers = [], progress = 0 }: JourneyTrackProps) {
  const at = Math.max(steps.map((s) => s.done).lastIndexOf(true), 0);
  const n = steps.length;
  return (
    <div className={`${styles.track} ${n > 5 ? styles.trackMany : ''}`}>
      <div className={styles.trackRoad} aria-hidden="true" style={{ left: `${50 / n}%`, right: `${50 / n}%` }}>
        <span style={{ width: `${(Math.min(Math.max(n > 1 ? at / (n - 1) : 0, progress), 1) * 100).toFixed(2)}%` }} />
      </div>
      <ol aria-label={label} style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
        {steps.map((s, i) => (
          <li key={s.label} className={styles.stop} aria-current={i === at ? 'step' : undefined}>
            <span className={styles.stopMarker}>{i === at && marker}</span>
            <span className={`${styles.dot} ${i <= at ? styles.dotDone : ''} ${late && i === at + 1 ? styles.dotLate : ''}`} />
            <span className={i === at ? styles.stopNow : styles.stopLabel}>{s.label}</span>
            {late && i === at + 1 ? <span className={styles.late}>{late}</span> : s.note && <span className={styles.wait}>{s.note}</span>}
          </li>
        ))}
      </ol>
      {markers.length > 0 && (
        <ul className={styles.trackMarks} aria-label="Follow-ups" style={{ left: `${50 / n}%`, right: `${50 / n}%` }}>
          {markers.map((m) => (
            <li
              key={m.key}
              className={`${styles.trackMark} ${m.tone === 'done' ? styles.trackMarkDone : m.tone === 'late' ? styles.trackMarkLate : ''}`}
              style={{ left: `${(Math.min(Math.max(m.position, 0), 1) * 100).toFixed(2)}%` }}
              data-tip={m.text}
              tabIndex={0}
              aria-label={m.text}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
