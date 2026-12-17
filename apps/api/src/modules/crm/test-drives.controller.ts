import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import type {
  ApiListResponse,
  ApiResponse,
  CreateTestDriveRequest,
  TestDrive,
  TestDriveView,
  UpdateTestDriveRequest,
} from '@erp/shared-types';
import { RequirePermissions } from '../../auth/auth.decorators';
import { list, ok } from '../../common/http/responses';
import { validateQuery } from '../../common/validation/schema';
import { ValidationPipe } from '../../common/validation/validation.pipe';
import { createTestDriveSchema, testDriveQuerySchema, updateTestDriveSchema } from './test-drives.schema';
import { TestDrivesService } from './test-drives.service';

/**
 * /api/crm/test-drives. Test drives are lead activity, so they use the leads permissions.
 * Filters: ?status=&leadId=&customerId=
 */
@Controller('crm/test-drives')
export class TestDrivesController {
  constructor(private readonly testDrives: TestDrivesService) {}

  @Get()
  @RequirePermissions('leads:read')
  async findAll(@Query() query: unknown): Promise<ApiListResponse<TestDriveView>> {
    return list(await this.testDrives.list(validateQuery(testDriveQuerySchema, query)));
  }

  @Get(':id')
  @RequirePermissions('leads:read')
  async findOne(@Param('id') id: string): Promise<ApiResponse<TestDrive>> {
    return ok(await this.testDrives.get(id));
  }

  @Post()
  @RequirePermissions('leads:write')
  async create(@Body(new ValidationPipe(createTestDriveSchema, 'create')) body: CreateTestDriveRequest): Promise<ApiResponse<TestDrive>> {
    return ok(await this.testDrives.create(body));
  }

  @Patch(':id')
  @RequirePermissions('leads:write')
  async update(
    @Param('id') id: string,
    @Body(new ValidationPipe(updateTestDriveSchema, 'update')) body: UpdateTestDriveRequest,
  ): Promise<ApiResponse<TestDrive>> {
    return ok(await this.testDrives.update(id, body));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions('leads:delete')
  async remove(@Param('id') id: string): Promise<void> {
    await this.testDrives.remove(id);
  }
}
