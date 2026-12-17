import { Controller, Get } from '@nestjs/common';
import type { ApiListResponse, Role } from '@erp/shared-types';
import { RequirePermissions } from '../../auth/auth.decorators';
import { list } from '../../common/http/responses';
import { RolesRepository } from './roles.repository';

/** Roles are defined in mock-data/roles.json and are read-only through the API. */
@Controller('admin/roles')
export class RolesController {
  constructor(private readonly roles: RolesRepository) {}

  @Get()
  @RequirePermissions('users:read')
  async findAll(): Promise<ApiListResponse<Role>> {
    return list(await this.roles.findAll());
  }
}
