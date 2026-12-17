import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import type {
  ApiListResponse,
  ApiResponse,
  CompleteFollowUpRequest,
  CompleteFollowUpResponse,
  CreateFollowUpRequest,
  FollowUp,
  FollowUpView,
  UpdateFollowUpRequest,
} from '@erp/shared-types';
import { RequirePermissions } from '../../auth/auth.decorators';
import { list, ok } from '../../common/http/responses';
import { validateQuery } from '../../common/validation/schema';
import { ValidationPipe } from '../../common/validation/validation.pipe';
import { completeFollowUpSchema, createFollowUpSchema, followUpQuerySchema, updateFollowUpSchema } from './follow-ups.schema';
import { FollowUpsService } from './follow-ups.service';

/**
 * /api/crm/follow-ups. Follow-ups are lead activity, so they use the leads permissions.
 * Filters: ?status=&when=(overdue|today|upcoming)&leadId=&customerId=&assignedToId=
 */
@Controller('crm/follow-ups')
export class FollowUpsController {
  constructor(private readonly followUps: FollowUpsService) {}

  @Get()
  @RequirePermissions('leads:read')
  async findAll(@Query() query: unknown): Promise<ApiListResponse<FollowUpView>> {
    return list(await this.followUps.list(validateQuery(followUpQuerySchema, query)));
  }

  @Get(':id')
  @RequirePermissions('leads:read')
  async findOne(@Param('id') id: string): Promise<ApiResponse<FollowUp>> {
    return ok(await this.followUps.get(id));
  }

  @Post()
  @RequirePermissions('leads:write')
  async create(@Body(new ValidationPipe(createFollowUpSchema, 'create')) body: CreateFollowUpRequest): Promise<ApiResponse<FollowUp>> {
    return ok(await this.followUps.create(body));
  }

  @Patch(':id')
  @RequirePermissions('leads:write')
  async update(
    @Param('id') id: string,
    @Body(new ValidationPipe(updateFollowUpSchema, 'update')) body: UpdateFollowUpRequest,
  ): Promise<ApiResponse<FollowUp>> {
    return ok(await this.followUps.update(id, body));
  }

  @Post(':id/complete')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('leads:write')
  async complete(
    @Param('id') id: string,
    @Body(new ValidationPipe(completeFollowUpSchema, 'create')) body: CompleteFollowUpRequest,
  ): Promise<ApiResponse<CompleteFollowUpResponse>> {
    return ok(await this.followUps.complete(id, body));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions('leads:delete')
  async remove(@Param('id') id: string): Promise<void> {
    await this.followUps.remove(id);
  }
}
