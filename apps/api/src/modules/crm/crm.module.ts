import { Module } from '@nestjs/common';
import { EmployeesModule } from '../employees/employees.module';
import { InventoryModule } from '../inventory/inventory.module';
import { CrmOverviewService } from './crm-overview.service';
import { CrmController } from './crm.controller';
import { CustomersController } from './customers.controller';
import { CustomersRepository } from './customers.repository';
import { CustomersService } from './customers.service';
import { FollowUpsController } from './follow-ups.controller';
import { FollowUpsRepository } from './follow-ups.repository';
import { FollowUpsService } from './follow-ups.service';
import { LeadsController } from './leads.controller';
import { LeadsRepository } from './leads.repository';
import { LeadsService } from './leads.service';
import { TestDrivesController } from './test-drives.controller';
import { TestDrivesRepository } from './test-drives.repository';
import { TestDrivesService } from './test-drives.service';
import { BookingsRepository } from '../sales/bookings.repository';
import { QuotationsRepository } from '../sales/quotations.repository';

/**
 * CRM module: /api/crm/{customers,leads,follow-ups,test-drives,summary,sales-executives}.
 * Imports Inventory (vehicles for test drives) and Employees (sales executives).
 */
@Module({
  imports: [EmployeesModule, InventoryModule],
  controllers: [CrmController, CustomersController, LeadsController, FollowUpsController, TestDrivesController],
  providers: [
    CustomersRepository,
    CustomersService,
    LeadsRepository,
    LeadsService,
    FollowUpsRepository,
    FollowUpsService,
    TestDrivesRepository,
    TestDrivesService,
    CrmOverviewService,
    // Read-only, for the customer delete check (Sales imports this module, so it cannot be imported back).
    QuotationsRepository,
    BookingsRepository,
  ],
  exports: [CrmOverviewService, CustomersRepository, CustomersService, LeadsRepository, LeadsService, FollowUpsRepository, FollowUpsService, TestDrivesRepository],
})
export class CrmModule {}
