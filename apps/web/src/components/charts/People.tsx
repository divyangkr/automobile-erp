'use client';

import Link from 'next/link';
import type { LeadView } from '@erp/shared-types';
import { daysBetween } from '@/lib/dashboard/date-range';
import { formatShortDate, plural } from '@/lib/format';
import { NEUTRAL, SERIES, STATUS } from './palette';
import { TipBody, useChartTooltip } from './Tooltip';
import charts from './Charts.module.css';
import styles from './Graphics.module.css';

interface PeopleGroup {
  key: string;
  label: string;
  colour: string;
  /** Waving: needs someone. Hollow: nothing planned or recorded. */
  pose?: 'waving' | 'hollow';
}

interface Person {
  key: string;
  group: string;
  name?: string;
  detail: string;
  href?: string;
}

/** Figures drawn before the rest become "+n". */
const LIMIT = 40;

export function PersonIcon({ colour, pose, height = 30 }: { colour: string; pose?: PeopleGroup['pose']; height?: number }) {
  const paint = pose === 'hollow' ? { fill: '#ffffff', stroke: '#98a2b3', strokeWidth: 1.5 } : { fill: colour };
  return (
    <svg width={(height * 22) / 30} height={height} viewBox="0 0 22 30" aria-hidden="true" style={{ display: 'block', flex: 'none' }}>
      {pose === 'waving' && <path d="M15.5 17L19.8 8.5" stroke={colour} strokeWidth="3.2" strokeLinecap="round" />}
      <circle cx="11" cy="7" r="4.8" {...paint} />
      <path d="M3.6 28V20C3.6 15.8 6.4 13.4 11 13.4S18.4 15.8 18.4 20V28Z" strokeLinejoin="round" {...paint} />
    </svg>
  );
}

/** One figure per person, grouped and labelled. `passive` inside a summary card: hover only, no links. */
function People({ label, groups, people, passive = false }: { label: string; groups: PeopleGroup[]; people: Person[]; passive?: boolean }) {
  const tip = useChartTooltip();
  const ordered = groups.flatMap((group) => people.filter((p) => p.group === group.key).map((person) => ({ person, group })));
  const count = (key: string) => people.filter((p) => p.group === key).length;
  return (
    <div className={styles.mini} ref={tip.ref}>
      <div
        className={styles.crowd}
        role={passive ? 'img' : 'group'}
        aria-label={`${label}: ${groups.map((g) => `${count(g.key)} ${g.label}`).join(', ')}`}
      >
        {ordered.slice(0, LIMIT).map(({ person, group }) => {
          const icon = <PersonIcon colour={group.colour} pose={group.pose} height={passive ? 24 : 40} />;
          const hover = tip.bind(<TipBody title={person.name} lines={[{ label: group.label, value: person.detail, colour: group.colour }]} />);
          return person.href && !passive ? (
            <Link key={person.key} href={person.href} className={styles.person} aria-label={`${person.name}, ${group.label}: ${person.detail}`} {...hover}>
              {icon}
            </Link>
          ) : (
            <span key={person.key} {...hover}>
              {icon}
            </span>
          );
        })}
        {ordered.length > LIMIT && <span className={styles.miniMore}>+{ordered.length - LIMIT}</span>}
      </div>
      <ul className={charts.legend} aria-hidden={passive || undefined}>
        {groups.map((g) => (
          <li key={g.key}>
            <span className={charts.key} style={g.pose === 'hollow' ? { border: '1.5px solid #98a2b3' } : { background: g.colour }} aria-hidden="true" />
            <strong>{count(g.key)}</strong> {g.label}
          </li>
        ))}
      </ul>
      {tip.node}
    </div>
  );
}

const LEAD_GROUPS: PeopleGroup[] = [
  { key: 'overdue', label: 'overdue', colour: STATUS.critical, pose: 'waving' },
  { key: 'on_track', label: 'on track', colour: SERIES[0] },
  { key: 'unplanned', label: 'nothing planned', colour: NEUTRAL, pose: 'hollow' },
];

/** One figure per active lead: waving when the next follow-up is overdue, hollow when none is planned. */
export function LeadPeople({ leads, today, passive }: { leads: LeadView[]; today: string; passive?: boolean }) {
  const people = leads
    .filter((l) => l.status !== 'converted' && l.status !== 'lost')
    .sort((a, b) => (a.nextFollowUpOn ?? '9').localeCompare(b.nextFollowUpOn ?? '9'))
    .map((l): Person => {
      const base = { key: l.id, name: l.fullName, href: `/crm/leads/${l.id}` };
      if (!l.nextFollowUpOn) return { ...base, group: 'unplanned', detail: `enquired ${formatShortDate(l.enquiryDate)}` };
      const late = daysBetween(l.nextFollowUpOn, today);
      if (late > 0) return { ...base, group: 'overdue', detail: `${plural(late, 'day')} late` };
      return { ...base, group: 'on_track', detail: late === 0 ? 'due today' : `due ${formatShortDate(l.nextFollowUpOn)}` };
    });
  return <People label="Active leads" groups={LEAD_GROUPS} people={people} passive={passive} />;
}

const ATTENDANCE_GROUPS: PeopleGroup[] = [
  { key: 'present', label: 'present', colour: STATUS.good },
  { key: 'leave', label: 'on leave', colour: SERIES[0] },
  { key: 'absent', label: 'absent', colour: SERIES[1] },
  { key: 'notMarked', label: 'not marked', colour: NEUTRAL, pose: 'hollow' },
];

/** One figure per active employee by today's attendance. */
export function TeamPeople({ counts }: { counts: { present: number; leave: number; absent: number; notMarked: number } }) {
  const people = (['present', 'leave', 'absent', 'notMarked'] as const).flatMap((group) =>
    Array.from({ length: counts[group] }, (_, i): Person => ({ key: `${group}${i}`, group, detail: plural(counts[group], 'person', 'people') })),
  );
  return <People label="Attendance today" groups={ATTENDANCE_GROUPS} people={people} />;
}
