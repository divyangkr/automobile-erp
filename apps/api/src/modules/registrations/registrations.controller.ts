import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import type {
  AddRemarkRequest,
  AllotNumberRequest,
  ApiListResponse,
  ApiResponse,
  AuthUser,
  ChecklistItemRequest,
  CreateRegistrationRequest,
  CustomerUpdateRequest,
  RecordRcRequest,
  RegistrationCandidate,
  RegistrationDecisionRequest,
  RegistrationDetail,
  RegistrationDocument,
  RegistrationIntegrationStatus,
  RegistrationView,
  ResolveRemarkRequest,
  SubmitRegistrationRequest,
  UpdateRegistrationRequest,
} from '@erp/shared-types';
import { CurrentUser, RequirePermissions } from '../../auth/auth.decorators';
import { list, ok } from '../../common/http/responses';
import { validateQuery } from '../../common/validation/schema';
import { ValidationPipe } from '../../common/validation/validation.pipe';
import {
  addRemarkSchema,
  allotNumberSchema,
  checklistItemSchema,
  createRegistrationSchema,
  customerUpdateSchema,
  decisionSchema,
  recordRcSchema,
  registrationQuerySchema,
  resolveRemarkSchema,
  submitSchema,
  updateRegistrationSchema,
} from './registrations.schema';
import { RegistrationsService } from './registrations.service';

/**
 * Vehicle registration (RTO): /api/registrations. Registration is part of the sale, so it uses the booking
 * permissions: bookings:read to view (Sales, Inventory, Accounts), bookings:write to change (Sales), and
 * bookings:delete to delete one not yet submitted (Administrator).
 */
@Controller('registrations')
export class RegistrationsController {
  constructor(private readonly registrations: RegistrationsService) {}

  @Get()
  @RequirePermissions('bookings:read')
  async findAll(@Query() query: unknown): Promise<ApiListResponse<RegistrationView>> {
    return list(await this.registrations.list(validateQuery(registrationQuerySchema, query)));
  }

  @Get('candidates')
  @RequirePermissions('bookings:read')
  async candidates(): Promise<ApiListResponse<RegistrationCandidate>> {
    return list(await this.registrations.candidates());
  }

  @Get('integration')
  @RequirePermissions('bookings:read')
  integration(): ApiResponse<RegistrationIntegrationStatus> {
    return ok(this.registrations.integration());
  }

  @Get(':id')
  @RequirePermissions('bookings:read')
  async findOne(@Param('id') id: string): Promise<ApiResponse<RegistrationDetail>> {
    return ok(await this.registrations.detail(id));
  }

  @Post()
  @RequirePermissions('bookings:write')
  async create(
    @Body(new ValidationPipe(createRegistrationSchema, 'create')) body: CreateRegistrationRequest,
    @CurrentUser() user: AuthUser,
  ): Promise<ApiResponse<RegistrationDetail>> {
    return ok(await this.registrations.create(body, user));
  }

  @Patch(':id')
  @RequirePermissions('bookings:write')
  async update(
    @Param('id') id: string,
    @Body(new ValidationPipe(updateRegistrationSchema, 'update')) body: Partial<UpdateRegistrationRequest>,
    @CurrentUser() user: AuthUser,
  ): Promise<ApiResponse<RegistrationDetail>> {
    return ok(await this.registrations.update(id, body, user));
  }

  @Patch(':id/checklist/:key')
  @RequirePermissions('bookings:write')
  async checklist(
    @Param('id') id: string,
    @Param('key') key: string,
    @Body(new ValidationPipe(checklistItemSchema, 'create')) body: ChecklistItemRequest,
  ): Promise<ApiResponse<RegistrationDetail>> {
    return ok(await this.registrations.setChecklistItem(id, key as RegistrationDocument, body.done));
  }

  @Post(':id/submit')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('bookings:write')
  async submit(
    @Param('id') id: string,
    @Body(new ValidationPipe(submitSchema, 'create')) body: SubmitRegistrationRequest,
    @CurrentUser() user: AuthUser,
  ): Promise<ApiResponse<RegistrationDetail>> {
    return ok(await this.registrations.submit(id, body, user));
  }

  @Post(':id/decision')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('bookings:write')
  async decide(
    @Param('id') id: string,
    @Body(new ValidationPipe(decisionSchema, 'create')) body: RegistrationDecisionRequest,
    @CurrentUser() user: AuthUser,
  ): Promise<ApiResponse<RegistrationDetail>> {
    return ok(await this.registrations.decide(id, body, user));
  }

  @Post(':id/remarks')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('bookings:write')
  async addRemark(
    @Param('id') id: string,
    @Body(new ValidationPipe(addRemarkSchema, 'create')) body: AddRemarkRequest,
  ): Promise<ApiResponse<RegistrationDetail>> {
    return ok(await this.registrations.addRemark(id, body));
  }

  @Post(':id/remarks/:remarkId/resolve')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('bookings:write')
  async resolveRemark(
    @Param('id') id: string,
    @Param('remarkId', ParseIntPipe) remarkId: number,
    @Body(new ValidationPipe(resolveRemarkSchema, 'create')) body: ResolveRemarkRequest,
  ): Promise<ApiResponse<RegistrationDetail>> {
    return ok(await this.registrations.resolveRemark(id, remarkId, body.resolvedOn));
  }

  @Post(':id/number')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('bookings:write')
  async allotNumber(
    @Param('id') id: string,
    @Body(new ValidationPipe(allotNumberSchema, 'create')) body: AllotNumberRequest,
    @CurrentUser() user: AuthUser,
  ): Promise<ApiResponse<RegistrationDetail>> {
    return ok(await this.registrations.allotNumber(id, body, user));
  }

  @Post(':id/rc')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('bookings:write')
  async recordRc(
    @Param('id') id: string,
    @Body(new ValidationPipe(recordRcSchema, 'create')) body: RecordRcRequest,
    @CurrentUser() user: AuthUser,
  ): Promise<ApiResponse<RegistrationDetail>> {
    return ok(await this.registrations.recordRc(id, body, user));
  }

  @Post(':id/customer-updates')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('bookings:write')
  async customerUpdate(
    @Param('id') id: string,
    @Body(new ValidationPipe(customerUpdateSchema, 'create')) body: CustomerUpdateRequest,
    @CurrentUser() user: AuthUser,
  ): Promise<ApiResponse<RegistrationDetail>> {
    return ok(await this.registrations.recordCustomerUpdate(id, body.kind, user));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions('bookings:delete')
  async remove(@Param('id') id: string): Promise<void> {
    await this.registrations.remove(id);
  }
}
