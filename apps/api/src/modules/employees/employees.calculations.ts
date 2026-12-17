import type {
  AttendanceCounts,
  AttendanceRecord,
  AttendanceSummary,
  DateRange,
  Department,
  Employee,
  IsoDate,
  TeamSummary,
} from '@erp/shared-types';

/** Employee and attendance rules as pure functions, unit-tested in test/employees.spec.ts. */

export function countAttendance(records: Pick<AttendanceRecord, 'status'>[]): AttendanceCounts {
  const counts: AttendanceCounts = { present: 0, absent: 0, leave: 0 };
  for (const r of records) counts[r.status] += 1;
  return counts;
}

/** Totals and per-employee counts in the range: active employees, plus inactive ones with records in it. */
export function attendanceSummary(
  range: DateRange,
  employees: Employee[],
  departments: Department[],
  attendance: AttendanceRecord[],
): AttendanceSummary {
  const inRange = attendance.filter((a) => a.date >= range.from && a.date <= range.to);
  const departmentName = (id: string) => departments.find((d) => d.id === id)?.name ?? id;
  const rows = employees
    .map((e) => {
      const own = inRange.filter((a) => a.employeeId === e.id);
      return { employee: e, own };
    })
    .filter(({ employee, own }) => employee.status === 'active' || own.length > 0)
    .map(({ employee, own }) => ({
      employeeId: employee.id,
      employeeName: employee.fullName,
      departmentName: departmentName(employee.departmentId),
      status: employee.status,
      ...countAttendance(own),
    }))
    .sort((a, b) => a.employeeName.localeCompare(b.employeeName));
  return { range, totals: countAttendance(inRange), employees: rows };
}

/** Head counts and today's attendance for the Dashboard. */
export function teamSummary(today: IsoDate, employees: Employee[], departments: Department[], attendance: AttendanceRecord[]): TeamSummary {
  const active = employees.filter((e) => e.status === 'active');
  const activeIds = new Set(active.map((e) => e.id));
  const marked = attendance.filter((a) => a.date === today && activeIds.has(a.employeeId));
  const counts = countAttendance(marked);
  return {
    date: today,
    activeEmployees: active.length,
    inactiveEmployees: employees.length - active.length,
    byDepartment: departments
      .map((d) => ({ departmentId: d.id, name: d.name, active: active.filter((e) => e.departmentId === d.id).length }))
      .filter((d) => d.active > 0)
      .sort((a, b) => b.active - a.active || a.name.localeCompare(b.name)),
    today: { ...counts, notMarked: active.length - marked.length },
  };
}

/** An attendance date must be on or after the joining date and not in the future. */
export function attendanceDateProblem(date: IsoDate, joinedOn: IsoDate, today: IsoDate): string | undefined {
  if (date > today) return 'Attendance cannot be recorded for a future date';
  if (date < joinedOn) return 'Attendance cannot be recorded before the joining date';
  return undefined;
}
