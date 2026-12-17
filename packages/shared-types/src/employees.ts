import type { DateRange } from './dashboard';
import type { BaseRecord, IsoDate } from './records';
import type { RoleKey } from './auth';

// ---------------------------------------------------------------- departments

/** A dealership department. Seeded with Administration, Sales, Accounts, Inventory and Service. */
export interface Department extends BaseRecord {
  name: string;
  description?: string;
}

export interface CreateDepartmentRequest {
  name: string;
  description?: string;
}

export interface UpdateDepartmentRequest {
  name?: string;
  description?: string | null;
}

/** GET /api/employees/departments: with head counts. */
export interface DepartmentView extends Department {
  activeEmployees: number;
  inactiveEmployees: number;
}

// ---------------------------------------------------------------- employees

export type EmployeeStatus = 'active' | 'inactive';

/** A staff member. The id (EMP-0001) is the employee ID, unique and assigned by the system. */
export interface Employee extends BaseRecord {
  fullName: string;
  designation: string;
  /** One department at a time. */
  departmentId: string;
  phone: string;
  email: string;
  address?: string;
  joinedOn: IsoDate;
  status: EmployeeStatus;
  /** Set when the employee is made inactive. */
  inactiveFrom?: IsoDate;
}

export interface CreateEmployeeRequest {
  fullName: string;
  designation: string;
  departmentId: string;
  phone: string;
  email: string;
  address?: string;
  joinedOn: IsoDate;
}

export type UpdateEmployeeRequest = {
  [K in keyof CreateEmployeeRequest]?: CreateEmployeeRequest[K] | null;
};

/** POST /api/employees/:id/status */
export interface ChangeEmployeeStatusRequest {
  status: EmployeeStatus;
}

/** The application account linked to an employee (from the users collection). */
export interface EmployeeAccount {
  userId: string;
  email: string;
  role: RoleKey;
  roleName: string;
  active: boolean;
}

export interface EmployeeView extends Employee {
  departmentName: string;
  account?: EmployeeAccount;
}

export interface EmployeeDetail extends EmployeeView {
  /** Attendance in the current month to date. */
  attendanceThisMonth: AttendanceCounts;
  /** The latest 14 attendance records, newest first. */
  recentAttendance: AttendanceRecord[];
}

// ---------------------------------------------------------------- attendance

export type AttendanceStatus = 'present' | 'absent' | 'leave';

/** One record per employee per day. */
export interface AttendanceRecord extends BaseRecord {
  employeeId: string;
  date: IsoDate;
  status: AttendanceStatus;
  notes?: string;
}

export interface AttendanceView extends AttendanceRecord {
  employeeName: string;
  departmentName: string;
}

export interface CreateAttendanceRequest {
  employeeId: string;
  date: IsoDate;
  status: AttendanceStatus;
  notes?: string;
}

export interface UpdateAttendanceRequest {
  status?: AttendanceStatus;
  notes?: string | null;
}

/** POST /api/employees/attendance/register: a day's attendance for several employees (creates or updates). */
export interface AttendanceRegisterRequest {
  date: IsoDate;
  entries: { employeeId: string; status: AttendanceStatus; notes?: string }[];
}

export interface AttendanceCounts {
  present: number;
  absent: number;
  leave: number;
}

/** GET /api/employees/attendance/summary?from=&to= */
export interface AttendanceSummary {
  range: DateRange;
  totals: AttendanceCounts;
  /** Active employees, plus inactive ones with records in the range. */
  employees: (AttendanceCounts & { employeeId: string; employeeName: string; departmentName: string; status: EmployeeStatus })[];
}

/** GET /api/dashboard/team: current figures for the Dashboard. */
export interface TeamSummary {
  date: IsoDate;
  activeEmployees: number;
  inactiveEmployees: number;
  byDepartment: { departmentId: string; name: string; active: number }[];
  /** Attendance of active employees today. */
  today: AttendanceCounts & { notMarked: number };
}
