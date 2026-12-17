'use client';

import Link from 'next/link';
import type { TeamSummary } from '@erp/shared-types';
import { TeamPeople } from '@/components/charts/People';
import { formatNumber } from '@/lib/format';
import records from '@/components/ui/Records.module.css';

/** Head count by department and today's attendance (Employees module). */
export function TeamToday({ team }: { team: TeamSummary }) {
  const { today } = team;
  return (
    <ul className={`${records.list} ${records.listFill}`}>
      <li className={records.listItem}>
        <Link href="/employees" className={records.primary}>
          Active employees
        </Link>
        <span>
          {formatNumber(team.activeEmployees)}
          {team.inactiveEmployees > 0 ? <span className={records.muted}> · {formatNumber(team.inactiveEmployees)} inactive</span> : null}
        </span>
      </li>
      <li className={records.listItem}>
        <Link href="/employees/attendance" className={records.primary}>
          Attendance today
        </Link>
        <TeamPeople counts={today} />
      </li>
      {team.byDepartment.map((d) => (
        <li key={d.departmentId} className={records.listItem}>
          <Link href={`/employees?departmentId=${encodeURIComponent(d.departmentId)}`} className={records.link}>
            {d.name}
          </Link>
          <span>{formatNumber(d.active)}</span>
        </li>
      ))}
    </ul>
  );
}
