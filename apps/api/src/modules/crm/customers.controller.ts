import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import type { ApiListResponse, ApiResponse, Customer, NewRecord } from '@erp/shared-types';
import { RequirePermissions } from '../../auth/auth.decorators';
import { list, ok } from '../../common/http/responses';
import { validateQuery } from '../../common/validation/schema';
import { ValidationPipe } from '../../common/validation/validation.pipe';
import { customerQuerySchema, customerSchema } from './customers.schema';
import { CustomersService } from './customers.service';

/** /api/crm/customers. Filter: ?search= (name, phone, email, city, address or id). */
@Controller('crm/customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @RequirePermissions('customers:read')
  async findAll(@Query() query: unknown): Promise<ApiListResponse<Customer>> {
    return list(await this.customers.search(validateQuery(customerQuerySchema, query)));
  }

  @Get(':id')
  @RequirePermissions('customers:read')
  async findOne(@Param('id') id: string): Promise<ApiResponse<Customer>> {
    return ok(await this.customers.findOne(id));
  }

  @Post()
  @RequirePermissions('customers:write')
  async create(@Body(new ValidationPipe(customerSchema, 'create')) body: NewRecord<Customer>): Promise<ApiResponse<Customer>> {
    return ok(await this.customers.create(body));
  }

  @Patch(':id')
  @RequirePermissions('customers:write')
  async update(
    @Param('id') id: string,
    @Body(new ValidationPipe(customerSchema, 'update')) body: Partial<NewRecord<Customer>>,
  ): Promise<ApiResponse<Customer>> {
    return ok(await this.customers.update(id, body));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions('customers:delete')
  async remove(@Param('id') id: string): Promise<void> {
    await this.customers.remove(id);
  }
}
