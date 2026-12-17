import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { EmployeesModule } from '../modules/employees/employees.module';
import { UsersModule } from '../modules/users/users.module';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { PermissionsGuard } from './permissions.guard';
import { TokenService } from './token.service';

/**
 * Sign-in, sign-out and the two global guards. Guards run in the order listed:
 * AuthGuard (who is calling?) then PermissionsGuard (may they do this?).
 */
@Module({
  imports: [UsersModule, EmployeesModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    TokenService,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
})
export class AuthModule {}
