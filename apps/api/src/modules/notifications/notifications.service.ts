import { Injectable, NotFoundException } from '@nestjs/common';
import type { AppNotification, NotificationType } from '@erp/shared-types';
import type { Permission } from '@erp/shared-types';
import { RolesRepository } from '../users/roles.repository';
import { UsersRepository } from '../users/users.repository';
import { NotificationsRepository } from './notifications.repository';

/** How many notifications the bell shows. */
const LIMIT = 30;

export interface NotificationInput {
  type: NotificationType;
  title: string;
  detail: string;
  link: string;
  bookingId?: string;
}

/**
 * Messages for one user. Other modules call `notifyEmployee` when something an employee owns changes (Sales: a booking
 * waiting for a car, then the car allocated). Users see and mark read only their own.
 */
@Injectable()
export class NotificationsService {
  constructor(
    private readonly notifications: NotificationsRepository,
    private readonly users: UsersRepository,
    private readonly roles: RolesRepository,
  ) {}

  async forUser(userId: string): Promise<AppNotification[]> {
    return (await this.notifications.findAll())
      .filter((n) => n.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))
      .slice(0, LIMIT);
  }

  async markRead(userId: string, id: string): Promise<AppNotification> {
    const notification = await this.notifications.findById(id);
    if (!notification || notification.userId !== userId) throw new NotFoundException(`There is no notification ${id}`);
    if (notification.readAt) return notification;
    return (await this.notifications.update(id, { readAt: new Date().toISOString() })) ?? notification;
  }

  async markAllRead(userId: string): Promise<void> {
    const now = new Date().toISOString();
    for (const n of (await this.notifications.findAll()).filter((n) => n.userId === userId && !n.readAt)) {
      await this.notifications.update(n.id, { readAt: now });
    }
  }

  /** Sends to each active user signed in as this employee. Nothing happens when no employee is given. */
  async notifyEmployee(employeeId: string | undefined, input: NotificationInput): Promise<void> {
    if (!employeeId) return;
    const users = (await this.users.findAll()).filter((u) => u.employeeId === employeeId && u.active);
    for (const user of users) await this.notifications.create({ userId: user.id, ...input });
  }

  /** Sends to each active user whose role has this permission. Administrators are left out: they can do everything. */
  async notifyPermission(permission: Permission, input: NotificationInput): Promise<void> {
    const roles = new Set((await this.roles.findAll()).filter((r) => r.id !== 'admin' && r.permissions.includes(permission)).map((r) => r.id));
    const users = (await this.users.findAll()).filter((u) => u.active && roles.has(u.role));
    for (const user of users) await this.notifications.create({ userId: user.id, ...input });
  }

  /** Marks a booking's unread notifications of these types as read (for every user), once what they asked for has happened. */
  async resolve(bookingId: string, ...types: NotificationType[]): Promise<void> {
    const now = new Date().toISOString();
    for (const n of (await this.notifications.findAll()).filter((n) => n.bookingId === bookingId && types.includes(n.type) && !n.readAt)) {
      await this.notifications.update(n.id, { readAt: now });
    }
  }
}
