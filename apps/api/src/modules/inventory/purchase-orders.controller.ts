import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import type {
  AllocateUnitsRequest,
  ApiListResponse,
  ApiResponse,
  CancelPurchaseOrderRequest,
  DispatchUnitRequest,
  PlacePurchaseOrderRequest,
  PurchaseOrderDetail,
  PurchaseOrderView,
  PurchasePlanRow,
  UpdateUnitRequest,
} from '@erp/shared-types';
import { RequirePermissions } from '../../auth/auth.decorators';
import { list, ok } from '../../common/http/responses';
import { validateQuery } from '../../common/validation/schema';
import { ValidationPipe } from '../../common/validation/validation.pipe';
import {
  allocateUnitsSchema,
  cancelOrderSchema,
  dispatchUnitSchema,
  parsePurchaseOrder,
  placeOrderSchema,
  purchaseOrderQuerySchema,
  updateUnitSchema,
} from './purchase-orders.schema';
import { PurchaseOrdersService } from './purchase-orders.service';

/**
 * Procurement, part of Inventory: /api/inventory/purchase-planning and /api/inventory/purchase-orders.
 * Reading needs vehicles:read (Sales can look); every change needs vehicles:write (Inventory); deleting a draft is
 * for Administrators (vehicles:delete).
 */
@Controller('inventory')
export class PurchaseOrdersController {
  constructor(private readonly orders: PurchaseOrdersService) {}

  @Get('purchase-planning')
  @RequirePermissions('vehicles:read')
  async plan(): Promise<ApiListResponse<PurchasePlanRow>> {
    return list(await this.orders.plan());
  }

  @Get('purchase-orders')
  @RequirePermissions('vehicles:read')
  async findAll(@Query() query: unknown): Promise<ApiListResponse<PurchaseOrderView>> {
    return list(await this.orders.list(validateQuery(purchaseOrderQuerySchema, query)));
  }

  @Get('purchase-orders/:id')
  @RequirePermissions('vehicles:read')
  async findOne(@Param('id') id: string): Promise<ApiResponse<PurchaseOrderDetail>> {
    return ok(await this.orders.detail(id));
  }

  @Post('purchase-orders')
  @RequirePermissions('vehicles:write')
  async create(@Body() body: unknown): Promise<ApiResponse<PurchaseOrderDetail>> {
    return ok(await this.orders.create(parsePurchaseOrder(body, 'create')));
  }

  @Patch('purchase-orders/:id')
  @RequirePermissions('vehicles:write')
  async update(@Param('id') id: string, @Body() body: unknown): Promise<ApiResponse<PurchaseOrderDetail>> {
    return ok(await this.orders.update(id, parsePurchaseOrder(body, 'update')));
  }

  @Post('purchase-orders/:id/place')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('vehicles:write')
  async place(
    @Param('id') id: string,
    @Body(new ValidationPipe(placeOrderSchema, 'create')) body: PlacePurchaseOrderRequest,
  ): Promise<ApiResponse<PurchaseOrderDetail>> {
    return ok(await this.orders.place(id, body));
  }

  @Post('purchase-orders/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('vehicles:write')
  async cancel(
    @Param('id') id: string,
    @Body(new ValidationPipe(cancelOrderSchema, 'create')) body: CancelPurchaseOrderRequest,
  ): Promise<ApiResponse<PurchaseOrderDetail>> {
    return ok(await this.orders.cancel(id, body.reason));
  }

  @Post('purchase-orders/:id/units')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('vehicles:write')
  async allocate(
    @Param('id') id: string,
    @Body(new ValidationPipe(allocateUnitsSchema, 'create')) body: AllocateUnitsRequest,
  ): Promise<ApiResponse<PurchaseOrderDetail>> {
    return ok(await this.orders.allocate(id, body));
  }

  @Patch('purchase-orders/:id/units/:unitId')
  @RequirePermissions('vehicles:write')
  async updateUnit(
    @Param('id') id: string,
    @Param('unitId', ParseIntPipe) unitId: number,
    @Body(new ValidationPipe(updateUnitSchema, 'update')) body: Partial<UpdateUnitRequest>,
  ): Promise<ApiResponse<PurchaseOrderDetail>> {
    return ok(await this.orders.updateUnit(id, unitId, body));
  }

  @Post('purchase-orders/:id/units/:unitId/dispatch')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('vehicles:write')
  async dispatch(
    @Param('id') id: string,
    @Param('unitId', ParseIntPipe) unitId: number,
    @Body(new ValidationPipe(dispatchUnitSchema, 'create')) body: DispatchUnitRequest,
  ): Promise<ApiResponse<PurchaseOrderDetail>> {
    return ok(await this.orders.dispatch(id, unitId, body));
  }

  @Delete('purchase-orders/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions('vehicles:delete')
  async remove(@Param('id') id: string): Promise<void> {
    await this.orders.remove(id);
  }
}
