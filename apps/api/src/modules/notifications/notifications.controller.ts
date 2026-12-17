import { Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import type { ApiListResponse, ApiResponse, AppNotification, AuthUser } from '@erp/shared-types';
import { CurrentUser } from '../../auth/auth.decorators';
import { list, ok } from '../../common/http/responses';
import { NotificationsService } from './notifications.service';

/** /api/notifications: any signed-in user, for their own notifications only. */
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  async list(@CurrentUser() user: AuthUser): Promise<ApiListResponse<AppNotification>> {
    return list(await this.notifications.forUser(user.id));
  }

  @Post('read-all')
  @HttpCode(HttpStatus.OK)
  async readAll(@CurrentUser() user: AuthUser): Promise<ApiResponse<{ read: true }>> {
    await this.notifications.markAllRead(user.id);
    return ok({ read: true });
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.OK)
  async read(@Param('id') id: string, @CurrentUser() user: AuthUser): Promise<ApiResponse<AppNotification>> {
    return ok(await this.notifications.markRead(user.id, id));
  }
}
