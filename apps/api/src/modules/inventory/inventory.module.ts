import { Module } from '@nestjs/common';
import { CustomersRepository } from '../crm/customers.repository';
import { TestDrivesRepository } from '../crm/test-drives.repository';
import { EmployeesModule } from '../employees/employees.module';
import { BookingsRepository } from '../sales/bookings.repository';
import { QuotationsRepository } from '../sales/quotations.repository';
import { PurchaseOrdersController } from './purchase-orders.controller';
import { PurchaseOrdersRepository } from './purchase-orders.repository';
import { PurchaseOrdersService } from './purchase-orders.service';
import { VariantsController } from './variants.controller';
import { VariantsRepository } from './variants.repository';
import { VariantsService } from './variants.service';
import { VehiclesController } from './vehicles.controller';
import { VehiclesRepository } from './vehicles.repository';
import { VehiclesService } from './vehicles.service';

/**
 * Inventory module: /api/inventory/{variants,vehicles,summary,purchase-planning,purchase-orders}. Owns the vehicle
 * catalogue, vehicle records and procurement (orders to the manufacturer).
 * Sales imports this module and sets allotted/sold through its own actions.
 */
@Module({
  imports: [EmployeesModule],
  controllers: [VariantsController, VehiclesController, PurchaseOrdersController],
  providers: [
    VariantsRepository,
    VariantsService,
    VehiclesRepository,
    VehiclesService,
    PurchaseOrdersRepository,
    PurchaseOrdersService,
    // Read-only here. CRM and Sales import this module, so they cannot be imported back.
    BookingsRepository,
    QuotationsRepository,
    CustomersRepository,
    TestDrivesRepository,
  ],
  exports: [VehiclesRepository, VehiclesService, VariantsRepository, PurchaseOrdersRepository],
})
export class InventoryModule {}
