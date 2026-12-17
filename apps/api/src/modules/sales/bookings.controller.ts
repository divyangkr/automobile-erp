import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import type {
  AdjustmentRequest,
  AllocateVehicleRequest,
  ApiListResponse,
  ApiResponse,
  AuthUser,
  BookingDetail,
  BookingView,
  CancelBookingRequest,
  CompleteDeliveryRequest,
  CustomerDocumentRequest,
  RecordPaymentRequest,
  UpdateBookingRequest,
  UpdateDeliveryRequest,
  Vehicle,
} from '@erp/shared-types';
import { CurrentUser, RequirePermissions } from '../../auth/auth.decorators';
import { list, ok } from '../../common/http/responses';
import { validateQuery } from '../../common/validation/schema';
import { ValidationPipe } from '../../common/validation/validation.pipe';
import { BookingsService } from './bookings.service';
import {
  adjustmentSchema,
  allocateVehicleSchema,
  bookingQuerySchema,
  cancelBookingSchema,
  completeDeliverySchema,
  customerDocumentSchema,
  recordPaymentSchema,
  updateBookingSchema,
  updateDeliverySchema,
} from './sales.schema';

/**
 * /api/sales/bookings. Filters: ?search=&status=&customerId=&handoverStatus=
 * Bookings are created from accepted quotations (POST /api/sales/quotations/:id/convert).
 */
@Controller('sales/bookings')
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Get()
  @RequirePermissions('bookings:read')
  async findAll(@Query() query: unknown): Promise<ApiListResponse<BookingView>> {
    return list(await this.bookings.list(validateQuery(bookingQuerySchema, query)));
  }

  @Get(':id')
  @RequirePermissions('bookings:read')
  async findOne(@Param('id') id: string): Promise<ApiResponse<BookingDetail>> {
    return ok(await this.bookings.detail(id));
  }

  @Patch(':id')
  @RequirePermissions('bookings:write')
  async update(
    @Param('id') id: string,
    @Body(new ValidationPipe(updateBookingSchema, 'update')) body: UpdateBookingRequest,
  ): Promise<ApiResponse<BookingDetail>> {
    return ok(await this.bookings.update(id, body));
  }

  /** The customer's papers for registration, collected early. */
  @Patch(':id/documents/:key')
  @RequirePermissions('bookings:write')
  async customerDocument(
    @Param('id') id: string,
    @Param('key') key: string,
    @Body(new ValidationPipe(customerDocumentSchema, 'create')) body: CustomerDocumentRequest,
  ): Promise<ApiResponse<BookingDetail>> {
    return ok(await this.bookings.setCustomerDocument(id, key, body.done));
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('bookings:write')
  async cancel(
    @Param('id') id: string,
    @Body(new ValidationPipe(cancelBookingSchema, 'create')) body: CancelBookingRequest,
  ): Promise<ApiResponse<BookingDetail>> {
    return ok(await this.bookings.cancel(id, body.reason));
  }

  // Vehicle allocation is Inventory's job: it needs vehicles:write.
  @Get(':id/allocation-options')
  @RequirePermissions('bookings:read', 'vehicles:read')
  async allocationOptions(@Param('id') id: string): Promise<ApiListResponse<Vehicle>> {
    return list(await this.bookings.allocationOptions(id));
  }

  @Post(':id/allocate')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('bookings:read', 'vehicles:write')
  async allocate(
    @Param('id') id: string,
    @Body(new ValidationPipe(allocateVehicleSchema, 'create')) body: AllocateVehicleRequest,
  ): Promise<ApiResponse<BookingDetail>> {
    return ok(await this.bookings.allocate(id, body.vehicleId));
  }

  /** Payments after the booking amount. Recorded by accounts (payments:write). */
  @Post(':id/payments')
  @RequirePermissions('bookings:read', 'payments:write')
  async recordPayment(
    @Param('id') id: string,
    @Body(new ValidationPipe(recordPaymentSchema, 'create')) body: RecordPaymentRequest,
  ): Promise<ApiResponse<BookingDetail>> {
    return ok(await this.bookings.recordPayment(id, body));
  }

  /** Authorised change to the amount payable (Administrator). */
  @Post(':id/adjustments')
  @RequirePermissions('bookings:approve')
  async addAdjustment(
    @Param('id') id: string,
    @Body(new ValidationPipe(adjustmentSchema, 'create')) body: AdjustmentRequest,
    @CurrentUser() user: AuthUser,
  ): Promise<ApiResponse<BookingDetail>> {
    return ok(await this.bookings.addAdjustment(id, body, user));
  }

  @Patch(':id/delivery')
  @RequirePermissions('bookings:write')
  async updateDelivery(
    @Param('id') id: string,
    @Body(new ValidationPipe(updateDeliverySchema, 'update')) body: UpdateDeliveryRequest,
  ): Promise<ApiResponse<BookingDetail>> {
    return ok(await this.bookings.updateDelivery(id, body));
  }

  /** Hands over the vehicle and completes the sale. */
  @Post(':id/deliver')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('bookings:write')
  async deliver(
    @Param('id') id: string,
    @Body(new ValidationPipe(completeDeliverySchema, 'create')) body: CompleteDeliveryRequest,
  ): Promise<ApiResponse<BookingDetail>> {
    return ok(await this.bookings.deliver(id, body));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions('bookings:delete')
  async remove(@Param('id') id: string): Promise<void> {
    await this.bookings.remove(id);
  }
}
