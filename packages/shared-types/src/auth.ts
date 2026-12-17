import type { BaseRecord, IsoDateTime } from './records';

export type RoleKey = 'admin' | 'sales_executive' | 'inventory_manager' | 'accounts_executive';

/** Things a permission can apply to. Matches the API resources. */
export type PermissionResource =
  | 'customers'
  | 'leads'
  | 'vehicles'
  | 'bookings'
  | 'invoices'
  | 'payments'
  | 'expenses'
  | 'employees'
  | 'users'
  | 'ai';

/**
 * `write` covers create and update; `delete` is separate so it can be restricted further.
 * `approve` is for authorised actions such as adjusting the amount payable on a booking.
 */
export type PermissionAction = 'read' | 'write' | 'delete' | 'approve';

/** e.g. "customers:read". Granted to roles in mock-data/roles.json. */
export type Permission = `${PermissionResource}:${PermissionAction}`;

export interface Role extends BaseRecord {
  id: RoleKey;
  name: string;
  description: string;
  permissions: Permission[];
}

/** A person who can sign in. The password hash is never sent to clients. */
export interface User extends BaseRecord {
  name: string;
  email: string;
  role: RoleKey;
  /** Link to the employee record, if the user is a staff member. */
  employeeId?: string;
  active: boolean;
}

export interface CreateUserRequest {
  name: string;
  email: string;
  role: RoleKey;
  password: string;
  employeeId?: string;
  active?: boolean;
}

export type UpdateUserRequest = {
  [K in keyof CreateUserRequest]?: CreateUserRequest[K] | null;
};

/** The signed-in user with the role details the UI needs. */
export interface AuthUser extends User {
  roleName: string;
  permissions: Permission[];
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface DemoLoginRequest {
  userId: string;
}

export interface LoginResponse {
  /** Send as `Authorization: Bearer <token>`. */
  token: string;
  expiresAt: IsoDateTime;
  user: AuthUser;
}

/** An account offered for one-click sign-in when demo login is enabled. */
export interface DemoAccount {
  id: string;
  name: string;
  email: string;
  role: RoleKey;
  roleName: string;
}
