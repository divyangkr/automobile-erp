import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  AuthUser,
  CreateEmployeeRequest,
  Department,
  Employee,
  EmployeeDetail,
  EmployeeStatus,
  EmployeeView,
  Role,
  UpdateEmployeeRequest,
} from '@erp/shared-types';
import { monthToDate, todayInIndia } from '../../common/dates';
import { FieldConflictException, ValidationException } from '../../common/validation/validation.exception';
import { assertNotAfter, byId } from '../crm/crm.rules';
import { FollowUpsRepository } from '../crm/follow-ups.repository';
import { LeadsRepository } from '../crm/leads.repository';
import { TestDrivesRepository } from '../crm/test-drives.repository';
import { VehiclesRepository } from '../inventory/vehicles.repository';
import { BookingsRepository } from '../sales/bookings.repository';
import { QuotationsRepository } from '../sales/quotations.repository';
import { RolesRepository } from '../users/roles.repository';
import { UsersRepository, type UserRecord } from '../users/users.repository';
import { AttendanceRepository } from './attendance.repository';
import { DepartmentsRepository } from './departments.repository';
import { countAttendance } from './employees.calculations';
import type { EmployeeQuery } from './employees.schema';
import { EmployeesRepository } from './employees.repository';

/**
 * Employee profiles. The id (EMP-0001) is the employee ID. Making an employee inactive also disables their
 * application account, so they lose access at once; reactivating does not restore access by itself.
 */
@Injectable()
export class EmployeesService {
  constructor(
    private readonly employees: EmployeesRepository,
    private readonly departments: DepartmentsRepository,
    private readonly attendance: AttendanceRepository,
    private readonly users: UsersRepository,
    private readonly roles: RolesRepository,
    private readonly leads: LeadsRepository,
    private readonly followUps: FollowUpsRepository,
    private readonly testDrives: TestDrivesRepository,
    private readonly quotations: QuotationsRepository,
    private readonly bookings: BookingsRepository,
    private readonly vehicles: VehiclesRepository,
  ) {}

  async list(query: EmployeeQuery = {}): Promise<EmployeeView[]> {
    const context = await this.context();
    const term = query.search?.toLowerCase();
    return context.employees
      .filter((e) => !query.departmentId || e.departmentId === query.departmentId)
      .filter((e) => !query.status || e.status === query.status)
      .map((e) => this.view(e, context))
      .filter(
        (e) =>
          !term ||
          [e.id, e.fullName, e.designation, e.email, e.phone, e.departmentName, e.account?.email].some((v) => v?.toLowerCase().includes(term)),
      )
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }

  async detail(id: string): Promise<EmployeeDetail> {
    const employee = await this.getRecord(id);
    const context = await this.context();
    const own = (await this.attendance.findAll()).filter((a) => a.employeeId === id);
    const month = monthToDate(todayInIndia());
    return {
      ...this.view(employee, context),
      attendanceThisMonth: countAttendance(own.filter((a) => a.date >= month.from && a.date <= month.to)),
      recentAttendance: own.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 14),
    };
  }

  async create(input: CreateEmployeeRequest): Promise<EmployeeDetail> {
    await this.checkFields(input);
    const created = await this.employees.create({ ...input, fullName: input.fullName.trim(), status: 'active' });
    return this.detail(created.id);
  }

  async update(id: string, changes: UpdateEmployeeRequest): Promise<EmployeeDetail> {
    const employee = await this.getRecord(id);
    await this.checkFields(changes, id);
    if (changes.joinedOn && changes.joinedOn !== employee.joinedOn) {
      const first = (await this.attendance.findAll()).filter((a) => a.employeeId === id).map((a) => a.date).sort()[0];
      if (first && changes.joinedOn > first) {
        throw ValidationException.forField('joinedOn', `Attendance is recorded from ${first}, so the joining date cannot be later`);
      }
    }
    await this.employees.update(id, Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v ?? undefined])) as Partial<Employee>);
    return this.detail(id);
  }

  /** Active ↔ inactive. Deactivating disables the linked account; you cannot deactivate yourself. */
  async changeStatus(id: string, status: EmployeeStatus, currentUser: AuthUser): Promise<EmployeeDetail> {
    const employee = await this.getRecord(id);
    if (employee.status === status) return this.detail(id);
    if (status === 'inactive') {
      if (currentUser.employeeId === id) throw ValidationException.forField('status', 'You cannot make yourself inactive');
      await this.employees.update(id, { status, inactiveFrom: todayInIndia() });
      for (const user of (await this.users.findAll()).filter((u) => u.employeeId === id && u.active)) {
        await this.users.update(user.id, { active: false });
      }
    } else {
      await this.employees.update(id, { status, inactiveFrom: undefined });
    }
    return this.detail(id);
  }

  /** Only a record entered by mistake: anything that refers to the employee keeps it (make it inactive instead). */
  async remove(id: string): Promise<void> {
    await this.getRecord(id);
    const [users, attendance, leads, followUps, testDrives, quotations, bookings, vehicles] = await Promise.all([
      this.users.findAll(),
      this.attendance.findAll(),
      this.leads.findAll(),
      this.followUps.findAll(),
      this.testDrives.findAll(),
      this.quotations.findAll(),
      this.bookings.findAll(),
      this.vehicles.findAll(),
    ]);
    const uses: [string, boolean][] = [
      ['an application account', users.some((u) => u.employeeId === id)],
      ['attendance records', attendance.some((a) => a.employeeId === id)],
      ['leads', leads.some((l) => l.assignedToId === id)],
      ['follow-ups', followUps.some((f) => f.assignedToId === id)],
      ['test drives', testDrives.some((t) => t.salesExecutiveId === id)],
      ['quotations', quotations.some((q) => q.salesExecutiveId === id)],
      ['bookings', bookings.some((b) => b.salesExecutiveId === id || b.delivery?.handedOverById === id)],
      ['vehicle inspections', vehicles.some((v) => v.inspection?.inspectedById === id)],
    ];
    const found = uses.filter(([, used]) => used).map(([label]) => label);
    if (found.length > 0) {
      throw new ConflictException(`This employee has ${found.join(', ')}. Make them inactive instead of deleting.`);
    }
    await this.employees.delete(id);
  }

  async getRecord(id: string): Promise<Employee> {
    const employee = await this.employees.findById(id);
    if (!employee) throw new NotFoundException(`Employee ${id} was not found`);
    return employee;
  }

  // ---------------------------------------------------------------- helpers

  /** Department exists; email and phone unique among employees; joining date not in the future. */
  private async checkFields(fields: UpdateEmployeeRequest, exceptId?: string): Promise<void> {
    if (fields.departmentId && !(await this.departments.findById(fields.departmentId))) {
      throw ValidationException.forField('departmentId', `Department ${fields.departmentId} does not exist`);
    }
    assertNotAfter(fields.joinedOn ?? undefined, todayInIndia(), 'joinedOn', 'The joining date cannot be in the future');
    const others = (await this.employees.findAll()).filter((e) => e.id !== exceptId);
    if (fields.email) {
      const clash = others.find((e) => e.email.toLowerCase() === fields.email!.toLowerCase());
      if (clash) throw new FieldConflictException('email', `${clash.fullName} (${clash.id}) already uses this email`);
    }
    if (fields.phone) {
      const clash = others.find((e) => e.phone === fields.phone);
      if (clash) throw new FieldConflictException('phone', `${clash.fullName} (${clash.id}) already uses this phone number`);
    }
  }

  private async context() {
    const [employees, departments, users, roles] = await Promise.all([
      this.employees.findAll(),
      this.departments.findAll(),
      this.users.findAll(),
      this.roles.findAll(),
    ]);
    return { employees, departments: byId(departments), users, roles: byId(roles) };
  }

  private view(
    employee: Employee,
    context: { departments: Map<string, Department>; users: UserRecord[]; roles: Map<string, Role> },
  ): EmployeeView {
    const user = context.users.find((u) => u.employeeId === employee.id);
    return {
      ...employee,
      departmentName: context.departments.get(employee.departmentId)?.name ?? employee.departmentId,
      ...(user
        ? {
            account: {
              userId: user.id,
              email: user.email,
              role: user.role,
              roleName: context.roles.get(user.role)?.name ?? user.role,
              active: user.active,
            },
          }
        : {}),
    };
  }
}
