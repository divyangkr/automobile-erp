import { Module } from '@nestjs/common';
import { FollowUpsRepository } from '../crm/follow-ups.repository';
import { LeadsRepository } from '../crm/leads.repository';
import { TestDrivesRepository } from '../crm/test-drives.repository';
import { VehiclesRepository } from '../inventory/vehicles.repository';
import { BookingsRepository } from '../sales/bookings.repository';
import { QuotationsRepository } from '../sales/quotations.repository';
import { RolesRepository } from '../users/roles.repository';
import { UsersRepository } from '../users/users.repository';
import { AttendanceRepository } from './attendance.repository';
import { AttendanceService } from './attendance.service';
import { AttendanceController, DepartmentsController, EmployeesController } from './employees.controller';
import { DepartmentsRepository } from './departments.repository';
import { DepartmentsService } from './departments.service';
import { EmployeesRepository } from './employees.repository';
import { EmployeesService } from './employees.service';

/**
 * Employees module: /api/employees, /api/employees/departments, /api/employees/attendance.
 * Other modules import this one, so the repositories it reads from them (users, CRM, Sales, Inventory) are
 * registered here directly; repositories are stateless, so this avoids circular imports.
 */
@Module({
  controllers: [DepartmentsController, AttendanceController, EmployeesController],
  providers: [
    EmployeesRepository,
    DepartmentsRepository,
    AttendanceRepository,
    EmployeesService,
    DepartmentsService,
    AttendanceService,
    UsersRepository,
    RolesRepository,
    LeadsRepository,
    FollowUpsRepository,
    TestDrivesRepository,
    QuotationsRepository,
    BookingsRepository,
    VehiclesRepository,
  ],
  exports: [EmployeesRepository, DepartmentsRepository, AttendanceRepository, AttendanceService],
})
export class EmployeesModule {}
