import { Module } from '@nestjs/common';
import { EmployeesModule } from '../employees/employees.module';
import { RolesController } from './roles.controller';
import { RolesRepository } from './roles.repository';
import { UsersController } from './users.controller';
import { UsersRepository } from './users.repository';
import { UsersService } from './users.service';

/** User and role administration: /api/admin/users, /api/admin/roles */
@Module({
  imports: [EmployeesModule],
  controllers: [UsersController, RolesController],
  providers: [UsersRepository, RolesRepository, UsersService],
  exports: [UsersRepository, RolesRepository],
})
export class UsersModule {}
