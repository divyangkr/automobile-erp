import { Module } from '@nestjs/common';
import { CrmModule } from '../crm/crm.module';
import { EmployeesModule } from '../employees/employees.module';
import { InventoryModule } from '../inventory/inventory.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { GstRatesRepository } from '../finance/gst-rates.repository';
import { InvoicesRepository } from '../finance/invoices.repository';
import { RegistrationsRepository } from '../registrations/registrations.repository';
import { BookingsController } from './bookings.controller';
import { BookingsRepository } from './bookings.repository';
import { BookingsService } from './bookings.service';
import { PaymentsRepository } from './payments.repository';
import { QuotationsController } from './quotations.controller';
import { QuotationsRepository } from './quotations.repository';
import { QuotationsService } from './quotations.service';
import { SalesOverviewService } from './sales-overview.service';
import { SalesController } from './sales.controller';

/**
 * Sales module: /api/sales/{quotations,bookings,summary,catalogue}.
 * Owns customer payments against bookings (the payments collection), which Finance reads and adds to.
 * Uses CRM customers, Inventory vehicles and Employees; tells sales executives about allocation (Notifications).
 */
@Module({
  imports: [CrmModule, InventoryModule, EmployeesModule, NotificationsModule],
  controllers: [SalesController, QuotationsController, BookingsController],
  providers: [
    // Finance and Registrations records Sales uses (both import this module, so they cannot be imported back).
    InvoicesRepository,
    GstRatesRepository,
    RegistrationsRepository,
    BookingsRepository,
    BookingsService,
    PaymentsRepository,
    QuotationsRepository,
    QuotationsService,
    SalesOverviewService,
  ],
  exports: [BookingsRepository, BookingsService, PaymentsRepository, QuotationsRepository, QuotationsService, SalesOverviewService],
})
export class SalesModule {}
