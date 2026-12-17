import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import type {
  ApiListResponse,
  ApiResponse,
  AuthUser,
  CancelInvoiceRequest,
  CreateInvoiceRequest,
  InvoiceableBooking,
  InvoiceDetail,
  InvoiceView,
} from '@erp/shared-types';
import { CurrentUser, RequirePermissions } from '../../auth/auth.decorators';
import { list, ok } from '../../common/http/responses';
import { validateQuery } from '../../common/validation/schema';
import { ValidationPipe } from '../../common/validation/validation.pipe';
import { cancelInvoiceSchema, createInvoiceSchema, invoiceQuerySchema } from './finance.schema';
import { InvoicesService } from './invoices.service';

/**
 * /api/finance/invoices. Filters: ?search=&status=&paymentStatus=&from=&to=
 * Invoices are created from bookings and cancelled, never edited or deleted.
 */
@Controller('finance')
export class InvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Get('invoices')
  @RequirePermissions('invoices:read')
  async findAll(@Query() query: unknown): Promise<ApiListResponse<InvoiceView>> {
    return list(await this.invoices.list(validateQuery(invoiceQuerySchema, query)));
  }

  @Get('invoiceable-bookings')
  @RequirePermissions('invoices:write')
  async invoiceable(): Promise<ApiListResponse<InvoiceableBooking>> {
    return list(await this.invoices.invoiceable());
  }

  @Get('invoices/:id')
  @RequirePermissions('invoices:read')
  async findOne(@Param('id') id: string): Promise<ApiResponse<InvoiceDetail>> {
    return ok(await this.invoices.detail(id));
  }

  @Post('invoices')
  @RequirePermissions('invoices:write')
  async create(
    @Body(new ValidationPipe(createInvoiceSchema, 'create')) body: CreateInvoiceRequest,
    @CurrentUser() user: AuthUser,
  ): Promise<ApiResponse<InvoiceDetail>> {
    return ok(await this.invoices.create(body, user));
  }

  @Post('invoices/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('invoices:write')
  async cancel(
    @Param('id') id: string,
    @Body(new ValidationPipe(cancelInvoiceSchema, 'create')) body: CancelInvoiceRequest,
  ): Promise<ApiResponse<InvoiceDetail>> {
    return ok(await this.invoices.cancel(id, body.reason));
  }
}
