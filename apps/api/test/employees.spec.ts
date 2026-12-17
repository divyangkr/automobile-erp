import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { AttendanceRecord, Department, Employee } from '@erp/shared-types';
import type { Repository } from '../src/common/data/repository';
import { ValidationException } from '../src/common/validation/validation.exception';
import {
  attendanceDateProblem,
  attendanceSummary,
  countAttendance,
  teamSummary,
} from '../src/modules/employees/employees.calculations';
import { assertActiveEmployee } from '../src/modules/employees/employees.rules';

const stamp = { createdAt: '2026-11-01T09:30:00.000Z', updatedAt: '2026-11-01T09:30:00.000Z' };

const departments: Department[] = [
  { id: 'D1', name: 'Sales', ...stamp },
  { id: 'D2', name: 'Accounts', ...stamp },
  { id: 'D3', name: 'Service', ...stamp },
];

function employee(id: string, departmentId: string, status: Employee['status'] = 'active'): Employee {
  return {
    id, fullName: `Person ${id}`, designation: 'Staff', departmentId, phone: '9800000000', email: `${id}@x.in`,
    joinedOn: '2025-01-01', status, ...stamp,
  };
}

const att = (id: string, employeeId: string, date: string, status: AttendanceRecord['status']): AttendanceRecord => ({
  id, employeeId, date, status, ...stamp,
});

const employees = [employee('E1', 'D1'), employee('E2', 'D1'), employee('E3', 'D2'), employee('E4', 'D3', 'inactive')];
const attendance = [
  att('A1', 'E1', '2026-12-07', 'present'),
  att('A2', 'E2', '2026-12-07', 'leave'),
  att('A3', 'E1', '2026-12-08', 'present'),
  att('A4', 'E2', '2026-12-08', 'absent'),
  att('A5', 'E4', '2026-11-20', 'present'),
];

describe('employees: attendance', () => {
  it('counts present, absent and leave', () => {
    assert.deepEqual(countAttendance(attendance), { present: 3, absent: 1, leave: 1 });
  });

  it('summarises a range for active employees and inactive ones with records in it', () => {
    const december = attendanceSummary({ from: '2026-12-01', to: '2026-12-31' }, employees, departments, attendance);
    assert.deepEqual(december.totals, { present: 2, absent: 1, leave: 1 });
    assert.deepEqual(december.employees.map((e) => e.employeeId), ['E1', 'E2', 'E3'], 'inactive E4 has nothing in December');
    assert.deepEqual(december.employees.find((e) => e.employeeId === 'E2'), {
      employeeId: 'E2', employeeName: 'Person E2', departmentName: 'Sales', status: 'active', present: 0, absent: 1, leave: 1,
    });
    const november = attendanceSummary({ from: '2026-11-01', to: '2026-11-30' }, employees, departments, attendance);
    assert.ok(november.employees.some((e) => e.employeeId === 'E4' && e.status === 'inactive'));
  });

  it('dates must be between joining and today', () => {
    assert.equal(attendanceDateProblem('2026-12-08', '2025-01-01', '2026-12-08'), undefined);
    assert.match(attendanceDateProblem('2026-12-09', '2025-01-01', '2026-12-08') ?? '', /future/);
    assert.match(attendanceDateProblem('2024-12-31', '2025-01-01', '2026-12-08') ?? '', /joining/);
  });
});

describe('employees: team summary', () => {
  it('counts active staff by department and today’s attendance, with the unmarked', () => {
    const team = teamSummary('2026-12-08', employees, departments, attendance);
    assert.deepEqual([team.activeEmployees, team.inactiveEmployees], [3, 1]);
    assert.deepEqual(team.byDepartment.map((d) => [d.name, d.active]), [['Sales', 2], ['Accounts', 1]], 'empty departments are left out');
    assert.deepEqual(team.today, { present: 1, absent: 1, leave: 0, notMarked: 1 });
  });
});

describe('employees: no new work for inactive employees', () => {
  const repo = { findById: async (id: string) => employees.find((e) => e.id === id) } as unknown as Repository<Employee>;

  it('accepts active employees, an unchanged assignment and no assignment', async () => {
    await assertActiveEmployee(repo, 'E1', 'assignedToId');
    await assertActiveEmployee(repo, 'E4', 'assignedToId', 'E4');
    await assertActiveEmployee(repo, undefined, 'assignedToId');
    await assertActiveEmployee(repo, null, 'assignedToId');
  });

  it('refuses an inactive or unknown employee on the field', async () => {
    await assert.rejects(assertActiveEmployee(repo, 'E4', 'salesExecutiveId'), (error: ValidationException) => {
      assert.deepEqual(error.details, [{ field: 'salesExecutiveId', message: 'Person E4 is inactive and cannot be given new work' }]);
      return true;
    });
    await assert.rejects(assertActiveEmployee(repo, 'E9', 'salesExecutiveId'), /does not exist/);
  });
});
