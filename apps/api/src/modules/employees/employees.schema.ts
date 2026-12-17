import type {
  AttendanceStatus,
  ChangeEmployeeStatusRequest,
  CreateAttendanceRequest,
  CreateDepartmentRequest,
  CreateEmployeeRequest,
  EmployeeStatus,
  UpdateAttendanceRequest,
  UpdateDepartmentRequest,
} from '@erp/shared-types';
import type { Schema } from '../../common/validation/schema';

/** Request schemas for /api/employees. Cross-record rules are in the services. */

export const ATTENDANCE_STATUSES: readonly AttendanceStatus[] = ['present', 'absent', 'leave'];
const EMPLOYEE_STATUSES: readonly EmployeeStatus[] = ['active', 'inactive'];

export const employeeSchema: Schema<CreateEmployeeRequest> = {
  fullName: { type: 'string', minLength: 2, maxLength: 100 },
  designation: { type: 'string', minLength: 2, maxLength: 100 },
  departmentId: { type: 'string', label: 'Department' },
  phone: { type: 'string', format: 'phone' },
  email: { type: 'string', format: 'email' },
  address: { type: 'string', maxLength: 300, optional: true },
  joinedOn: { type: 'string', format: 'date', label: 'Joining date' },
};

export const employeeStatusSchema: Schema<ChangeEmployeeStatusRequest> = {
  status: { type: 'enum', values: EMPLOYEE_STATUSES },
};

export const createDepartmentSchema: Schema<CreateDepartmentRequest> = {
  name: { type: 'string', minLength: 2, maxLength: 60 },
  description: { type: 'string', maxLength: 300, optional: true },
};

export const updateDepartmentSchema: Schema<UpdateDepartmentRequest> = {
  name: { type: 'string', minLength: 2, maxLength: 60, optional: true },
  description: { type: 'string', maxLength: 300, optional: true },
};

export const attendanceSchema: Schema<CreateAttendanceRequest> = {
  employeeId: { type: 'string', label: 'Employee' },
  date: { type: 'string', format: 'date' },
  status: { type: 'enum', values: ATTENDANCE_STATUSES },
  notes: { type: 'string', maxLength: 200, optional: true },
};

export const updateAttendanceSchema: Schema<UpdateAttendanceRequest> = {
  status: { type: 'enum', values: ATTENDANCE_STATUSES, optional: true },
  notes: { type: 'string', maxLength: 200, optional: true },
};

export const registerDateSchema: Schema<{ date: string }> = { date: { type: 'string', format: 'date' } };

export const registerEntrySchema: Schema<{ employeeId: string; status: AttendanceStatus; notes?: string }> = {
  employeeId: { type: 'string', label: 'Employee' },
  status: { type: 'enum', values: ATTENDANCE_STATUSES },
  notes: { type: 'string', maxLength: 200, optional: true },
};

// ---------------------------------------------------------------- queries

const dateFilter = (label: string) => ({ type: 'string', format: 'date', label, optional: true }) as const;

export interface EmployeeQuery {
  search?: string;
  departmentId?: string;
  status?: EmployeeStatus;
}

export const employeeQuerySchema: Schema<EmployeeQuery> = {
  search: { type: 'string', maxLength: 100, optional: true },
  departmentId: { type: 'string', label: 'Department', optional: true },
  status: { type: 'enum', values: EMPLOYEE_STATUSES, optional: true },
};

export interface AttendanceQuery {
  employeeId?: string;
  departmentId?: string;
  status?: AttendanceStatus;
  date?: string;
  from?: string;
  to?: string;
}

export const attendanceQuerySchema: Schema<AttendanceQuery> = {
  employeeId: { type: 'string', label: 'Employee', optional: true },
  departmentId: { type: 'string', label: 'Department', optional: true },
  status: { type: 'enum', values: ATTENDANCE_STATUSES, optional: true },
  date: dateFilter('Date'),
  from: dateFilter('From'),
  to: dateFilter('To'),
};
