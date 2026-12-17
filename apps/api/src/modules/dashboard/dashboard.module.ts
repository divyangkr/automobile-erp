import { Module } from '@nestjs/common';
import { CrmModule } from '../crm/crm.module';
import { EmployeesModule } from '../employees/employees.module';
import { FinanceModule } from '../finance/finance.module';
import { InventoryModule } from '../inventory/inventory.module';
import { SalesModule } from '../sales/sales.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

/** Dashboard module: /api/dashboard/{sales,bookings,leads,stock,team,tasks,targets,activity}. Reads other modules' repositories; stores nothing. */
@Module({
  imports: [CrmModule, InventoryModule, SalesModule, FinanceModule, EmployeesModule],
  controllers: [DashboardController],
  providers: [DashboardService],
  exports: [DashboardService],
})
export class DashboardModule {}
