import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  AttendanceRecord,
  AttendanceRegisterRequest,
  AttendanceSummary,
  AttendanceView,
  CreateAttendanceRequest,
  Employee,
  UpdateAttendanceRequest,
} from '@erp/shared-types';
import { todayInIndia } from '../../common/dates';
import { validate } from '../../common/validation/schema';
import { FieldConflictException, ValidationException } from '../../common/validation/validation.exception';
import { byId } from '../crm/crm.rules';
import { parseDateRange } from '../dashboard/dashboard.schema';
import { AttendanceRepository } from './attendance.repository';
import { DepartmentsRepository } from './departments.repository';
import { attendanceDateProblem, attendanceSummary } from './employees.calculations';
import { registerDateSchema, registerEntrySchema, type AttendanceQuery } from './employees.schema';
import { EmployeesRepository } from './employees.repository';

/** Daily attendance: one record per employee per day; only active employees are marked. */
@Injectable()
export class AttendanceService {
  constructor(
    private readonly attendance: AttendanceRepository,
    private readonly employees: EmployeesRepository,
    private readonly departments: DepartmentsRepository,
  ) {}

  async list(query: AttendanceQuery = {}): Promise<AttendanceView[]> {
    const [records, employees, departments] = await Promise.all([
      this.attendance.findAll(),
      this.employees.findAll(),
      this.departments.findAll(),
    ]);
    const employeeMap = byId(employees);
    const departmentMap = byId(departments);
    return records
      .filter((a) => !query.employeeId || a.employeeId === query.employeeId)
      .filter((a) => !query.status || a.status === query.status)
      .filter((a) => !query.date || a.date === query.date)
      .filter((a) => (!query.from || a.date >= query.from) && (!query.to || a.date <= query.to))
      .map((a) => {
        const employee = employeeMap.get(a.employeeId);
        return {
          ...a,
          employeeName: employee?.fullName ?? a.employeeId,
          departmentId: employee?.departmentId,
          departmentName: employee ? (departmentMap.get(employee.departmentId)?.name ?? employee.departmentId) : '',
        };
      })
      .filter((a) => !query.departmentId || a.departmentId === query.departmentId)
      .map(({ departmentId: _departmentId, ...a }) => a)
      .sort((a, b) => b.date.localeCompare(a.date) || a.employeeName.localeCompare(b.employeeName));
  }

  async create(input: CreateAttendanceRequest): Promise<AttendanceRecord> {
    const employee = await this.markable(input.employeeId, input.date, 'employeeId');
    const existing = (await this.attendance.findAll()).find((a) => a.employeeId === input.employeeId && a.date === input.date);
    if (existing) {
      throw new FieldConflictException('date', `${employee.fullName} is already marked ${existing.status} on ${input.date}; change that record instead`);
    }
    return this.attendance.create(input);
  }

  async update(id: string, changes: UpdateAttendanceRequest): Promise<AttendanceRecord> {
    await this.getRecord(id);
    const updated = await this.attendance.update(id, {
      ...(changes.status ? { status: changes.status } : {}),
      ...('notes' in changes ? { notes: changes.notes ?? undefined } : {}),
    });
    return updated!;
  }

  async remove(id: string): Promise<void> {
    await this.getRecord(id);
    await this.attendance.delete(id);
  }

  /** A day's register: creates or updates one record per employee, so a day is never recorded twice. */
  async register(body: unknown): Promise<AttendanceView[]> {
    const { date } = validate(registerDateSchema, { date: (body as { date?: unknown })?.date }, 'create');
    const raw = (body as { entries?: unknown })?.entries;
    if (!Array.isArray(raw) || raw.length === 0) throw ValidationException.forField('entries', 'Mark at least one employee');
    const extra = Object.keys(body as object).filter((k) => k !== 'date' && k !== 'entries');
    if (extra.length) throw ValidationException.forField(extra[0], `"${extra[0]}" is not an allowed field`);

    const entries: AttendanceRegisterRequest['entries'] = raw.map((entry, index) => {
      try {
        return validate(registerEntrySchema, entry, 'create');
      } catch (error) {
        if (error instanceof ValidationException) {
          throw new ValidationException(error.details.map((d) => ({ field: `entries.${index}.${d.field}`, message: d.message })));
        }
        throw error;
      }
    });
    const seen = new Set<string>();
    for (const [index, entry] of entries.entries()) {
      if (seen.has(entry.employeeId)) throw ValidationException.forField(`entries.${index}.employeeId`, `${entry.employeeId} is listed twice`);
      seen.add(entry.employeeId);
      await this.markable(entry.employeeId, date, `entries.${index}.employeeId`);
    }

    const existing = (await this.attendance.findAll()).filter((a) => a.date === date);
    for (const entry of entries) {
      const record = existing.find((a) => a.employeeId === entry.employeeId);
      const notes = entry.notes?.trim() || undefined;
      if (record) await this.attendance.update(record.id, { status: entry.status, notes });
      else await this.attendance.create({ employeeId: entry.employeeId, date, status: entry.status, ...(notes ? { notes } : {}) });
    }
    return this.list({ date });
  }

  async summary(query: unknown): Promise<AttendanceSummary> {
    const range = parseDateRange(query, todayInIndia());
    const [employees, departments, attendance] = await Promise.all([
      this.employees.findAll(),
      this.departments.findAll(),
      this.attendance.findAll(),
    ]);
    return attendanceSummary(range, employees, departments, attendance);
  }

  private async getRecord(id: string): Promise<AttendanceRecord> {
    const record = await this.attendance.findById(id);
    if (!record) throw new NotFoundException(`Attendance record ${id} was not found`);
    return record;
  }

  /** The employee exists and is active, and the date is between joining and today. */
  private async markable(employeeId: string, date: string, field: string): Promise<Employee> {
    const employee = await this.employees.findById(employeeId);
    if (!employee) throw ValidationException.forField(field, `Employee ${employeeId} does not exist`);
    if (employee.status !== 'active') throw ValidationException.forField(field, `${employee.fullName} is inactive; attendance is not recorded`);
    const problem = attendanceDateProblem(date, employee.joinedOn, todayInIndia());
    if (problem) throw ValidationException.forField('date', problem);
    return employee;
  }
}
