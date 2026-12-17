import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import type {
  ApiListResponse,
  ApiResponse,
  BookingDetail,
  ConvertQuotationRequest,
  CreateQuotationRequest,
  QuotationStatusRequest,
  QuotationView,
  UpdateQuotationRequest,
} from '@erp/shared-types';
import { RequirePermissions } from '../../auth/auth.decorators';
import { list, ok } from '../../common/http/responses';
import { validateQuery } from '../../common/validation/schema';
import { ValidationPipe } from '../../common/validation/validation.pipe';
import { QuotationsService } from './quotations.service';
import {
  convertQuotationSchema,
  createQuotationSchema,
  quotationQuerySchema,
  quotationSchema,
  quotationStatusSchema,
} from './sales.schema';

/**
 * /api/sales/quotations. Filters: ?search=&status=&customerId=
 * Quotations use the bookings permissions: they are the first step of a booking.
 */
@Controller('sales/quotations')
export class QuotationsController {
  constructor(private readonly quotations: QuotationsService) {}

  @Get()
  @RequirePermissions('bookings:read')
  async findAll(@Query() query: unknown): Promise<ApiListResponse<QuotationView>> {
    return list(await this.quotations.list(validateQuery(quotationQuerySchema, query)));
  }

  @Get(':id')
  @RequirePermissions('bookings:read')
  async findOne(@Param('id') id: string): Promise<ApiResponse<QuotationView>> {
    return ok(await this.quotations.get(id));
  }

  @Post()
  @RequirePermissions('bookings:write')
  async create(@Body(new ValidationPipe(createQuotationSchema, 'create')) body: CreateQuotationRequest): Promise<ApiResponse<QuotationView>> {
    return ok(await this.quotations.create(body));
  }

  @Patch(':id')
  @RequirePermissions('bookings:write')
  async update(
    @Param('id') id: string,
    @Body(new ValidationPipe(quotationSchema, 'update')) body: UpdateQuotationRequest,
  ): Promise<ApiResponse<QuotationView>> {
    return ok(await this.quotations.update(id, body as Partial<Omit<CreateQuotationRequest, 'status'>>));
  }

  @Post(':id/status')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('bookings:write')
  async setStatus(
    @Param('id') id: string,
    @Body(new ValidationPipe(quotationStatusSchema, 'create')) body: QuotationStatusRequest,
  ): Promise<ApiResponse<QuotationView>> {
    return ok(await this.quotations.setStatus(id, body.status));
  }

  /** Accepted quotation → booking. The booking amount collected at the counter is recorded with it. */
  @Post(':id/convert')
  @RequirePermissions('bookings:write')
  async convert(
    @Param('id') id: string,
    @Body(new ValidationPipe(convertQuotationSchema, 'create')) body: ConvertQuotationRequest,
  ): Promise<ApiResponse<BookingDetail>> {
    return ok(await this.quotations.convert(id, body));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions('bookings:delete')
  async remove(@Param('id') id: string): Promise<void> {
    await this.quotations.remove(id);
  }
}
