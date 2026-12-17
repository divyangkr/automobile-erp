import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import type { ApiListResponse, ApiResponse, CreateVariantRequest, UpdateVariantRequest, VariantView } from '@erp/shared-types';
import { RequirePermissions } from '../../auth/auth.decorators';
import { list, ok } from '../../common/http/responses';
import { validateQuery } from '../../common/validation/schema';
import { ValidationPipe } from '../../common/validation/validation.pipe';
import { variantQuerySchema, variantSchema } from './vehicles.schema';
import { VariantsService } from './variants.service';

@Controller('inventory/variants')
export class VariantsController {
  constructor(private readonly variants: VariantsService) {}

  @Get()
  @RequirePermissions('vehicles:read')
  async findAll(@Query() query: unknown): Promise<ApiListResponse<VariantView>> {
    return list(await this.variants.findAll(validateQuery(variantQuerySchema, query)));
  }

  @Get(':id')
  @RequirePermissions('vehicles:read')
  async findOne(@Param('id') id: string): Promise<ApiResponse<VariantView>> {
    return ok(await this.variants.findOne(id));
  }

  @Post()
  @RequirePermissions('vehicles:write')
  async create(@Body(new ValidationPipe(variantSchema, 'create')) body: CreateVariantRequest): Promise<ApiResponse<VariantView>> {
    return ok(await this.variants.create(body));
  }

  @Patch(':id')
  @RequirePermissions('vehicles:write')
  async update(
    @Param('id') id: string,
    @Body(new ValidationPipe(variantSchema, 'update')) body: UpdateVariantRequest,
  ): Promise<ApiResponse<VariantView>> {
    return ok(await this.variants.update(id, body));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions('vehicles:delete')
  async remove(@Param('id') id: string): Promise<void> {
    await this.variants.remove(id);
  }
}
