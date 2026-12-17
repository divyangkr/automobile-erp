import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import type {
  ApiListResponse,
  ApiResponse,
  AuthUser,
  CreateExpenseRequest,
  CreateGstRateRequest,
  Expense,
  FinanceForecast,
  FinanceSummary,
  FinanceTask,
  GstRate,
  UpdateExpenseRequest,
  UpdateGstRateRequest,
} from '@erp/shared-types';
import { CurrentUser, RequirePermissions } from '../../auth/auth.decorators';
import { list, ok } from '../../common/http/responses';
import { validateQuery } from '../../common/validation/schema';
import { ValidationPipe } from '../../common/validation/validation.pipe';
import { ExpensesService } from './expenses.service';
import { FinanceSummaryService } from './finance-summary.service';
import { createGstRateSchema, expenseQuerySchema, expenseSchema, updateGstRateSchema } from './finance.schema';
import { GstRatesService } from './gst-rates.service';

/** /api/finance/summary, /api/finance/tasks, /api/finance/forecast, /api/finance/expenses (?search=&category=&from=&to=), /api/finance/gst-rates. */
@Controller('finance')
export class FinanceController {
  constructor(
    private readonly summaryService: FinanceSummaryService,
    private readonly expenses: ExpensesService,
    private readonly rates: GstRatesService,
  ) {}

  @Get('summary')
  @RequirePermissions('invoices:read')
  async summary(@Query() query: unknown): Promise<ApiResponse<FinanceSummary>> {
    return ok(await this.summaryService.summary(query));
  }

  /** Bookings to invoice, balances to collect and bills to pay, longest wait first. */
  @Get('tasks')
  @RequirePermissions('invoices:read')
  async tasks(@CurrentUser() user: AuthUser): Promise<ApiListResponse<FinanceTask>> {
    return list(await this.summaryService.tasks(user));
  }

  /** Cash expected in and out next month. */
  @Get('forecast')
  @RequirePermissions('invoices:read', 'expenses:read')
  async forecast(): Promise<ApiResponse<FinanceForecast>> {
    return ok(await this.summaryService.forecast());
  }

  @Get('expenses')
  @RequirePermissions('expenses:read')
  async expenseList(@Query() query: unknown): Promise<ApiListResponse<Expense>> {
    return list(await this.expenses.list(validateQuery(expenseQuerySchema, query)));
  }

  @Get('expenses/:id')
  @RequirePermissions('expenses:read')
  async expense(@Param('id') id: string): Promise<ApiResponse<Expense>> {
    return ok(await this.expenses.getRecord(id));
  }

  @Post('expenses')
  @RequirePermissions('expenses:write')
  async createExpense(@Body(new ValidationPipe(expenseSchema, 'create')) body: CreateExpenseRequest): Promise<ApiResponse<Expense>> {
    return ok(await this.expenses.create(body));
  }

  @Patch('expenses/:id')
  @RequirePermissions('expenses:write')
  async updateExpense(
    @Param('id') id: string,
    @Body(new ValidationPipe(expenseSchema, 'update')) body: UpdateExpenseRequest,
  ): Promise<ApiResponse<Expense>> {
    return ok(await this.expenses.update(id, body));
  }

  @Delete('expenses/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions('expenses:delete')
  async removeExpense(@Param('id') id: string): Promise<void> {
    await this.expenses.remove(id);
  }

  @Get('gst-rates')
  @RequirePermissions('invoices:read')
  async rateList(): Promise<ApiListResponse<GstRate>> {
    return list(await this.rates.list());
  }

  @Post('gst-rates')
  @RequirePermissions('invoices:approve')
  async createRate(@Body(new ValidationPipe(createGstRateSchema, 'create')) body: CreateGstRateRequest): Promise<ApiResponse<GstRate>> {
    return ok(await this.rates.create(body));
  }

  @Patch('gst-rates/:id')
  @RequirePermissions('invoices:approve')
  async updateRate(
    @Param('id') id: string,
    @Body(new ValidationPipe(updateGstRateSchema, 'update')) body: UpdateGstRateRequest,
  ): Promise<ApiResponse<GstRate>> {
    return ok(await this.rates.update(id, body));
  }

  @Delete('gst-rates/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions('invoices:approve')
  async removeRate(@Param('id') id: string): Promise<void> {
    await this.rates.remove(id);
  }
}
