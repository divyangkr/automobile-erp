import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import type {
  ApiListResponse,
  ApiResponse,
  AttendanceRecord,
  AttendanceSummary,
  AttendanceView,
  AuthUser,
  ChangeEmployeeStatusRequest,
  CreateAttendanceRequest,
  CreateDepartmentRequest,
  CreateEmployeeRequest,
  Department,
  DepartmentView,
  EmployeeDetail,
  EmployeeView,
  UpdateAttendanceRequest,
  UpdateDepartmentRequest,
  UpdateEmployeeRequest,
} from '@erp/shared-types';
import { CurrentUser, RequirePermissions } from '../../auth/auth.decorators';
import { list, ok } from '../../common/http/responses';
import { validateQuery } from '../../common/validation/schema';
import { ValidationPipe } from '../../common/validation/validation.pipe';
import { AttendanceService } from './attendance.service';
import { DepartmentsService } from './departments.service';
import {
  attendanceQuerySchema,
  attendanceSchema,
  createDepartmentSchema,
  employeeQuerySchema,
  employeeSchema,
  employeeStatusSchema,
  updateAttendanceSchema,
  updateDepartmentSchema,
} from './employees.schema';
import { EmployeesService } from './employees.service';

/** /api/employees/departments. Registered before EmployeesController so the path is not read as an employee id. */
@Controller('employees/departments')
export class DepartmentsController {
  constructor(private readonly departments: DepartmentsService) {}

  @Get()
  @RequirePermissions('employees:read')
  async findAll(): Promise<ApiListResponse<DepartmentView>> {
    return list(await this.departments.list());
  }

  @Post()
  @RequirePermissions('employees:write')
  async create(@Body(new ValidationPipe(createDepartmentSchema, 'create')) body: CreateDepartmentRequest): Promise<ApiResponse<Department>> {
    return ok(await this.departments.create(body));
  }

  @Patch(':id')
  @RequirePermissions('employees:write')
  async update(
    @Param('id') id: string,
    @Body(new ValidationPipe(updateDepartmentSchema, 'update')) body: UpdateDepartmentRequest,
  ): Promise<ApiResponse<Department>> {
    return ok(await this.departments.update(id, body));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions('employees:delete')
  async remove(@Param('id') id: string): Promise<void> {
    await this.departments.remove(id);
  }
}

/** /api/employees/attendance. Filters: ?employeeId=&departmentId=&status=&date=&from=&to= */
@Controller('employees/attendance')
export class AttendanceController {
  constructor(private readonly attendance: AttendanceService) {}

  @Get()
  @RequirePermissions('employees:read')
  async findAll(@Query() query: unknown): Promise<ApiListResponse<AttendanceView>> {
    return list(await this.attendance.list(validateQuery(attendanceQuerySchema, query)));
  }

  @Get('summary')
  @RequirePermissions('employees:read')
  async summary(@Query() query: unknown): Promise<ApiResponse<AttendanceSummary>> {
    return ok(await this.attendance.summary(query));
  }

  @Post()
  @RequirePermissions('employees:write')
  async create(@Body(new ValidationPipe(attendanceSchema, 'create')) body: CreateAttendanceRequest): Promise<ApiResponse<AttendanceRecord>> {
    return ok(await this.attendance.create(body));
  }

  @Post('register')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('employees:write')
  async register(@Body() body: unknown): Promise<ApiListResponse<AttendanceView>> {
    return list(await this.attendance.register(body));
  }

  @Patch(':id')
  @RequirePermissions('employees:write')
  async update(
    @Param('id') id: string,
    @Body(new ValidationPipe(updateAttendanceSchema, 'update')) body: UpdateAttendanceRequest,
  ): Promise<ApiResponse<AttendanceRecord>> {
    return ok(await this.attendance.update(id, body));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions('employees:delete')
  async remove(@Param('id') id: string): Promise<void> {
    await this.attendance.remove(id);
  }
}

/** /api/employees. Filters: ?search=&departmentId=&status= */
@Controller('employees')
export class EmployeesController {
  constructor(private readonly employees: EmployeesService) {}

  @Get()
  @RequirePermissions('employees:read')
  async findAll(@Query() query: unknown): Promise<ApiListResponse<EmployeeView>> {
    return list(await this.employees.list(validateQuery(employeeQuerySchema, query)));
  }

  @Get(':id')
  @RequirePermissions('employees:read')
  async findOne(@Param('id') id: string): Promise<ApiResponse<EmployeeDetail>> {
    return ok(await this.employees.detail(id));
  }

  @Post()
  @RequirePermissions('employees:write')
  async create(@Body(new ValidationPipe(employeeSchema, 'create')) body: CreateEmployeeRequest): Promise<ApiResponse<EmployeeDetail>> {
    return ok(await this.employees.create(body));
  }

  @Patch(':id')
  @RequirePermissions('employees:write')
  async update(
    @Param('id') id: string,
    @Body(new ValidationPipe(employeeSchema, 'update')) body: UpdateEmployeeRequest,
  ): Promise<ApiResponse<EmployeeDetail>> {
    return ok(await this.employees.update(id, body));
  }

  @Post(':id/status')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('employees:write')
  async changeStatus(
    @Param('id') id: string,
    @Body(new ValidationPipe(employeeStatusSchema, 'create')) body: ChangeEmployeeStatusRequest,
    @CurrentUser() currentUser: AuthUser,
  ): Promise<ApiResponse<EmployeeDetail>> {
    return ok(await this.employees.changeStatus(id, body.status, currentUser));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions('employees:delete')
  async remove(@Param('id') id: string): Promise<void> {
    await this.employees.remove(id);
  }
}
