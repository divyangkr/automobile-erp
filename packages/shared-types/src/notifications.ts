import type { BaseRecord, IsoDateTime } from './records';

/**
 * allocation_pending: (sales executive) their booking waits for Inventory to allocate a car;
 * allocation_needed: (Inventory) a new booking needs a car; vehicle_allocated: (sales executive) the car is allocated.
 */
export type NotificationType = 'allocation_pending' | 'allocation_needed' | 'vehicle_allocated';

/** A message for one user, created by the API when something they own changes. Only its read state ever changes. */
export interface AppNotification extends BaseRecord {
  userId: string;
  type: NotificationType;
  title: string;
  detail: string;
  /** Web path the notification opens. */
  link: string;
  bookingId?: string;
  readAt?: IsoDateTime;
}
