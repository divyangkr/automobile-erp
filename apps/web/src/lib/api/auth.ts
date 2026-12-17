import type { ApiListResponse, ApiResponse, AuthUser, DemoAccount, LoginResponse } from '@erp/shared-types';
import { apiGet, apiPost } from './client';

export async function login(email: string, password: string): Promise<LoginResponse> {
  return (await apiPost<ApiResponse<LoginResponse>>('/auth/login', { email, password })).data;
}

export async function demoLogin(userId: string): Promise<LoginResponse> {
  return (await apiPost<ApiResponse<LoginResponse>>('/auth/demo-login', { userId })).data;
}

export async function getCurrentUser(signal?: AbortSignal): Promise<AuthUser> {
  return (await apiGet<ApiResponse<AuthUser>>('/auth/me', { signal })).data;
}

export async function getDemoAccounts(signal?: AbortSignal): Promise<DemoAccount[]> {
  return (await apiGet<ApiListResponse<DemoAccount>>('/auth/demo-accounts', { signal })).data;
}

export function logout(): Promise<void> {
  return apiPost<void>('/auth/logout');
}
