import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import type { ApiListResponse, ApiResponse, ConvertLeadResponse, CreateLeadRequest, LeadInput, LeadView } from '@erp/shared-types';
import { RequirePermissions } from '../../auth/auth.decorators';
import { list, ok } from '../../common/http/responses';
import { validate, validateQuery } from '../../common/validation/schema';
import { ValidationPipe } from '../../common/validation/validation.pipe';
import { convertLeadSchema, createLeadSchema, leadQuerySchema, leadSchema } from './leads.schema';
import { LeadsService } from './leads.service';

/** /api/crm/leads. Filters: ?search=&status=&source=&assignedToId=(id|unassigned)&customerId= */
@Controller('crm/leads')
export class LeadsController {
  constructor(private readonly leads: LeadsService) {}

  @Get()
  @RequirePermissions('leads:read')
  async findAll(@Query() query: unknown): Promise<ApiListResponse<LeadView>> {
    return list(await this.leads.list(validateQuery(leadQuerySchema, query)));
  }

  @Get(':id')
  @RequirePermissions('leads:read')
  async findOne(@Param('id') id: string): Promise<ApiResponse<LeadView>> {
    return ok(await this.leads.get(id));
  }

  @Post()
  @RequirePermissions('leads:write')
  async create(@Body(new ValidationPipe(createLeadSchema, 'create')) body: CreateLeadRequest): Promise<ApiResponse<LeadView>> {
    return ok(await this.leads.create(body));
  }

  @Patch(':id')
  @RequirePermissions('leads:write')
  async update(
    @Param('id') id: string,
    @Body(new ValidationPipe(leadSchema, 'update')) body: Partial<LeadInput>,
  ): Promise<ApiResponse<LeadView>> {
    return ok(await this.leads.update(id, body));
  }

  /** Lead → customer. The body is optional. Creating a customer needs customers:write as well. */
  @Post(':id/convert')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('leads:write', 'customers:write')
  async convert(@Param('id') id: string, @Body() body: unknown): Promise<ApiResponse<ConvertLeadResponse>> {
    return ok(await this.leads.convert(id, validate(convertLeadSchema, body ?? {}, 'create')));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions('leads:delete')
  async remove(@Param('id') id: string): Promise<void> {
    await this.leads.remove(id);
  }
}
