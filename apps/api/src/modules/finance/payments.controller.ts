import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import type { ApiListResponse, ApiResponse, Payment, PaymentView, RecordInvoicePaymentRequest } from '@erp/shared-types';
import { RequirePermissions } from '../../auth/auth.decorators';
import { list, ok } from '../../common/http/responses';
import { validateQuery } from '../../common/validation/schema';
import { ValidationPipe } from '../../common/validation/validation.pipe';
import { paymentQuerySchema, recordPaymentSchema } from './finance.schema';
import { PaymentsService } from './payments.service';

/** /api/finance/payments. Filters: ?search=&mode=&invoiceId=&from=&to= */
@Controller('finance/payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get()
  @RequirePermissions('payments:read')
  async findAll(@Query() query: unknown): Promise<ApiListResponse<PaymentView>> {
    return list(await this.payments.list(validateQuery(paymentQuerySchema, query)));
  }

  @Get(':id')
  @RequirePermissions('payments:read')
  async findOne(@Param('id') id: string): Promise<ApiResponse<Payment>> {
    return ok(await this.payments.findOne(id));
  }

  @Post()
  @RequirePermissions('payments:write')
  async record(@Body(new ValidationPipe(recordPaymentSchema, 'create')) body: RecordInvoicePaymentRequest): Promise<ApiResponse<Payment>> {
    return ok(await this.payments.record(body));
  }
}
