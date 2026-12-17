import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './auth/auth.module';
import { AiModule } from './modules/ai/ai.module';
import { WhatsAppModule } from './modules/whatsapp/whatsapp.module';
import { DataModule } from './common/data/data.module';
import { appConfig } from './config/configuration';
import { HealthModule } from './health/health.module';
import { CrmModule } from './modules/crm/crm.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { EmployeesModule } from './modules/employees/employees.module';
import { FinanceModule } from './modules/finance/finance.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { RegistrationsModule } from './modules/registrations/registrations.module';
import { SalesModule } from './modules/sales/sales.module';
import { UsersModule } from './modules/users/users.module';

/**
 * Root module of the modular monolith. Each business area is its own Nest
 * module under src/modules/<name>; infrastructure lives in common/, auth/ and health/.
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.local', '.env'],
      load: [appConfig],
    }),
    DataModule,
    AuthModule,
    HealthModule,
    UsersModule,
    EmployeesModule,
    CrmModule,
    InventoryModule,
    SalesModule,
    FinanceModule,
    RegistrationsModule,
    DashboardModule,
    NotificationsModule,
    AiModule,
    WhatsAppModule,
  ],
})
export class AppModule {}
