import type { DemoLoginRequest, LoginRequest } from '@erp/shared-types';
import type { Schema } from '../common/validation/schema';

export const loginSchema: Schema<LoginRequest> = {
  email: { type: 'string', format: 'email' },
  password: { type: 'string', maxLength: 200 },
};

export const demoLoginSchema: Schema<DemoLoginRequest> = {
  userId: { type: 'string', label: 'User' },
};
