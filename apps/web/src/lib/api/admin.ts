import type { ApiListResponse, CreateUserRequest, Role, UpdateUserRequest, User } from '@erp/shared-types';
import { apiGet } from './client';
import { createResourceApi } from './resource';

export const usersApi = createResourceApi<User, CreateUserRequest, UpdateUserRequest>('/admin/users');

export async function listRoles(signal?: AbortSignal): Promise<Role[]> {
  return (await apiGet<ApiListResponse<Role>>('/admin/roles', { signal })).data;
}
