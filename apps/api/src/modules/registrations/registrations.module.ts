import { Module } from '@nestjs/common';
import { CrmModule } from '../crm/crm.module';
import { FinanceModule } from '../finance/finance.module';
import { InventoryModule } from '../inventory/inventory.module';
import { SalesModule } from '../sales/sales.module';
import { RegistrationsController } from './registrations.controller';
import { RegistrationsRepository } from './registrations.repository';
import { RegistrationsService } from './registrations.service';
import { NotConnectedVahanGateway } from './vahan/not-connected.gateway';
import { VAHAN_GATEWAY } from './vahan/vahan.gateway';

/**
 * Registrations (RTO): /api/registrations. Reads Sales bookings, CRM customers, Inventory vehicles and Finance
 * invoices by id. VAHAN_GATEWAY is the not-connected gateway until an officially authorised integration exists.
 */
@Module({
  imports: [CrmModule, InventoryModule, SalesModule, FinanceModule],
  controllers: [RegistrationsController],
  providers: [RegistrationsRepository, RegistrationsService, { provide: VAHAN_GATEWAY, useClass: NotConnectedVahanGateway }],
  exports: [RegistrationsRepository, RegistrationsService],
})
export class RegistrationsModule {}
