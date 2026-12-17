import { Module } from '@nestjs/common';
import { CrmModule } from '../crm/crm.module';
import { InventoryModule } from '../inventory/inventory.module';
import { RegistrationsRepository } from '../registrations/registrations.repository';
import { SalesModule } from '../sales/sales.module';
import { ExpensesRepository } from './expenses.repository';
import { ExpensesService } from './expenses.service';
import { FinanceSummaryService } from './finance-summary.service';
import { FinanceController } from './finance.controller';
import { GstRatesRepository } from './gst-rates.repository';
import { GstRatesService } from './gst-rates.service';
import { InvoicesController } from './invoices.controller';
import { InvoicesRepository } from './invoices.repository';
import { InvoicesService } from './invoices.service';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';

/**
 * Finance module: /api/finance/{invoices, invoiceable-bookings, payments, expenses, gst-rates, summary, forecast}.
 * Payments are stored by Sales (PaymentsRepository); Finance records them against invoices under the Sales rules.
 */
@Module({
  imports: [CrmModule, InventoryModule, SalesModule],
  controllers: [InvoicesController, PaymentsController, FinanceController],
  providers: [
    InvoicesRepository,
    GstRatesRepository,
    ExpensesRepository,
    // Invoicing starts the registration (Registrations imports this module, so it cannot be imported back).
    RegistrationsRepository,
    InvoicesService,
    PaymentsService,
    ExpensesService,
    GstRatesService,
    FinanceSummaryService,
  ],
  exports: [InvoicesRepository, InvoicesService, FinanceSummaryService, GstRatesRepository, ExpensesRepository],
})
export class FinanceModule {}
