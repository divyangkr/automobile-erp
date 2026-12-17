import type { ApiListResponse, ApiResponse, AppNotification } from '@erp/shared-types';
import { apiGet, apiPost } from './client';

/** The signed-in user's notifications (GET/POST /api/notifications). */

export async function listNotifications(signal?: AbortSignal): Promise<AppNotification[]> {
  return (await apiGet<ApiListResponse<AppNotification>>('/notifications', { signal })).data;
}

export async function markNotificationRead(id: string): Promise<AppNotification> {
  return (await apiPost<ApiResponse<AppNotification>>(`/notifications/${id}/read`)).data;
}

export async function markAllNotificationsRead(): Promise<void> {
  await apiPost('/notifications/read-all');
}
