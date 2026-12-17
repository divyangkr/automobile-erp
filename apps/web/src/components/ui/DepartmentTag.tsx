import type { CSSProperties } from 'react';
import { DEPARTMENTS, DEPARTMENT_ORDER, type Department } from '@/lib/departments';
import styles from './DepartmentTag.module.css';

/** The department a metric belongs to: its colour and name (never the colour alone). */
export function DepartmentTag({ department }: { department: Department }) {
  const { label, colour } = DEPARTMENTS[department];
  return (
    <span className={styles.tag} style={{ '--dept': colour } as CSSProperties}>
      <span className={styles.dot} style={{ background: colour }} aria-hidden="true" />
      {label}
    </span>
  );
}

/** Key to the department colours, e.g. under the Dashboard heading. */
export function DepartmentLegend({ departments = DEPARTMENT_ORDER }: { departments?: Department[] }) {
  return (
    <ul className={styles.legend} aria-label="Department colours">
      {departments.map((d) => (
        <li key={d}>
          <DepartmentTag department={d} />
        </li>
      ))}
    </ul>
  );
}

/** Inline style that gives a card its department's accent stripe (see `.accent` in Card and MetricCard). */
export function accentStyle(department?: Department) {
  return department ? ({ '--accent': DEPARTMENTS[department].colour } as CSSProperties) : undefined;
}
