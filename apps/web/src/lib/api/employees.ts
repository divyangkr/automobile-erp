import type {
  ApiListResponse,
  ApiResponse,
  AttendanceRegisterRequest,
  AttendanceStatus,
  AttendanceSummary,
  AttendanceView,
  CreateDepartmentRequest,
  CreateEmployeeRequest,
  DateRange,
  Department,
  DepartmentView,
  EmployeeDetail,
  EmployeeStatus,
  EmployeeView,
  UpdateDepartmentRequest,
  UpdateEmployeeRequest,
} from '@erp/shared-types';
import { apiDelete, apiGet, apiPatch, apiPost, withQuery } from './client';

/**
 * Employees endpoints (/api/employees/*). Application accounts are the existing users (/api/admin/users), linked
 * to an employee by employeeId.
 */

const employeePath = (id: string) => `/employees/${encodeURIComponent(id)}`;
const departmentPath = (id: string) => `/employees/departments/${encodeURIComponent(id)}`;

// ---------------------------------------------------------------- employees

export interface EmployeeFilters {
  search?: string;
  departmentId?: string;
  status?: EmployeeStatus;
}

export async function listEmployees(filters: EmployeeFilters = {}, signal?: AbortSignal): Promise<EmployeeView[]> {
  return (await apiGet<ApiListResponse<EmployeeView>>(withQuery('/employees', { ...filters }), { signal })).data;
}

export async function getEmployee(id: string, signal?: AbortSignal): Promise<EmployeeDetail> {
  return (await apiGet<ApiResponse<EmployeeDetail>>(employeePath(id), { signal })).data;
}

export async function createEmployee(input: CreateEmployeeRequest): Promise<EmployeeDetail> {
  return (await apiPost<ApiResponse<EmployeeDetail>>('/employees', input)).data;
}

export async function updateEmployee(id: string, changes: UpdateEmployeeRequest): Promise<EmployeeDetail> {
  return (await apiPatch<ApiResponse<EmployeeDetail>>(employeePath(id), changes)).data;
}

export async function changeEmployeeStatus(id: string, status: EmployeeStatus): Promise<EmployeeDetail> {
  return (await apiPost<ApiResponse<EmployeeDetail>>(`${employeePath(id)}/status`, { status })).data;
}

export function deleteEmployee(id: string): Promise<void> {
  return apiDelete(employeePath(id));
}

// ---------------------------------------------------------------- departments

export async function listDepartments(signal?: AbortSignal): Promise<DepartmentView[]> {
  return (await apiGet<ApiListResponse<DepartmentView>>('/employees/departments', { signal })).data;
}

export async function createDepartment(input: CreateDepartmentRequest): Promise<Department> {
  return (await apiPost<ApiResponse<Department>>('/employees/departments', input)).data;
}

export async function updateDepartment(id: string, changes: UpdateDepartmentRequest): Promise<Department> {
  return (await apiPatch<ApiResponse<Department>>(departmentPath(id), changes)).data;
}

export function deleteDepartment(id: string): Promise<void> {
  return apiDelete(departmentPath(id));
}

// ---------------------------------------------------------------- attendance

export interface AttendanceFilters {
  employeeId?: string;
  departmentId?: string;
  status?: AttendanceStatus;
  date?: string;
  from?: string;
  to?: string;
}

export async function listAttendance(filters: AttendanceFilters = {}, signal?: AbortSignal): Promise<AttendanceView[]> {
  return (await apiGet<ApiListResponse<AttendanceView>>(withQuery('/employees/attendance', { ...filters }), { signal })).data;
}

export async function saveAttendanceRegister(input: AttendanceRegisterRequest): Promise<AttendanceView[]> {
  return (await apiPost<ApiListResponse<AttendanceView>>('/employees/attendance/register', input)).data;
}

export async function getAttendanceSummary(range: DateRange, signal?: AbortSignal): Promise<AttendanceSummary> {
  return (await apiGet<ApiResponse<AttendanceSummary>>(withQuery('/employees/attendance/summary', { ...range }), { signal })).data;
}
