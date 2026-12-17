import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import type { ApiListResponse, ApiResponse, AuthUser, CreateUserRequest, User } from '@erp/shared-types';
import { CurrentUser, RequirePermissions } from '../../auth/auth.decorators';
import { list, ok } from '../../common/http/responses';
import { ValidationPipe } from '../../common/validation/validation.pipe';
import { userSchema } from './users.schema';
import { UsersService } from './users.service';

@Controller('admin/users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @RequirePermissions('users:read')
  async findAll(): Promise<ApiListResponse<User>> {
    return list(await this.users.findAll());
  }

  @Get(':id')
  @RequirePermissions('users:read')
  async findOne(@Param('id') id: string): Promise<ApiResponse<User>> {
    return ok(await this.users.findOne(id));
  }

  @Post()
  @RequirePermissions('users:write')
  async create(@Body(new ValidationPipe(userSchema, 'create')) body: CreateUserRequest): Promise<ApiResponse<User>> {
    return ok(await this.users.create(body));
  }

  @Patch(':id')
  @RequirePermissions('users:write')
  async update(
    @Param('id') id: string,
    @Body(new ValidationPipe(userSchema, 'update')) body: Partial<CreateUserRequest>,
    @CurrentUser() currentUser: AuthUser,
  ): Promise<ApiResponse<User>> {
    return ok(await this.users.update(id, body, currentUser));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions('users:delete')
  async remove(@Param('id') id: string, @CurrentUser() currentUser: AuthUser): Promise<void> {
    await this.users.remove(id, currentUser);
  }
}
