import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import type {
  ApiListResponse,
  ApiResponse,
  AuthUser,
  CreateVehicleRequest,
  InspectVehicleRequest,
  InventorySummary,
  ReceiveVehicleRequest,
  UpdateVehicleRequest,
  VehicleDetail,
  VehicleView,
} from '@erp/shared-types';
import { CurrentUser, RequirePermissions } from '../../auth/auth.decorators';
import { list, ok } from '../../common/http/responses';
import { validateQuery } from '../../common/validation/schema';
import { ValidationPipe } from '../../common/validation/validation.pipe';
import {
  createVehicleSchema,
  inspectVehicleSchema,
  receiveVehicleSchema,
  updateVehicleSchema,
  vehicleQuerySchema,
} from './vehicles.schema';
import { VehiclesService } from './vehicles.service';

@Controller('inventory')
export class VehiclesController {
  constructor(private readonly vehicles: VehiclesService) {}

  @Get('summary')
  @RequirePermissions('vehicles:read')
  async summary(): Promise<ApiResponse<InventorySummary>> {
    return ok(await this.vehicles.summary());
  }

  @Get('vehicles')
  @RequirePermissions('vehicles:read')
  async findAll(@Query() query: unknown): Promise<ApiListResponse<VehicleView>> {
    return list(await this.vehicles.findAll(validateQuery(vehicleQuerySchema, query)));
  }

  @Get('vehicles/:id')
  @RequirePermissions('vehicles:read')
  async findOne(@Param('id') id: string): Promise<ApiResponse<VehicleDetail>> {
    return ok(await this.vehicles.findOne(id));
  }

  @Post('vehicles')
  @RequirePermissions('vehicles:write')
  async create(@Body(new ValidationPipe(createVehicleSchema, 'create')) body: CreateVehicleRequest): Promise<ApiResponse<VehicleDetail>> {
    return ok(await this.vehicles.create(body));
  }

  @Patch('vehicles/:id')
  @RequirePermissions('vehicles:write')
  async update(
    @Param('id') id: string,
    @Body(new ValidationPipe(updateVehicleSchema, 'update')) body: UpdateVehicleRequest,
  ): Promise<ApiResponse<VehicleDetail>> {
    return ok(await this.vehicles.update(id, body));
  }

  @Post('vehicles/:id/receive')
  @RequirePermissions('vehicles:write')
  async receive(
    @Param('id') id: string,
    @Body(new ValidationPipe(receiveVehicleSchema, 'create')) body: ReceiveVehicleRequest,
  ): Promise<ApiResponse<VehicleDetail>> {
    return ok(await this.vehicles.receive(id, body));
  }

  @Post('vehicles/:id/inspect')
  @RequirePermissions('vehicles:write')
  async inspect(
    @Param('id') id: string,
    @Body(new ValidationPipe(inspectVehicleSchema, 'create')) body: InspectVehicleRequest,
    @CurrentUser() user: AuthUser,
  ): Promise<ApiResponse<VehicleDetail>> {
    return ok(await this.vehicles.inspect(id, body, user));
  }

  @Delete('vehicles/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions('vehicles:delete')
  async remove(@Param('id') id: string): Promise<void> {
    await this.vehicles.remove(id);
  }
}
