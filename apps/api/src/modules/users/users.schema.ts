import type { CreateUserRequest } from '@erp/shared-types';
import type { Schema } from '../../common/validation/schema';

export const userSchema: Schema<CreateUserRequest> = {
  name: { type: 'string', minLength: 2, maxLength: 100 },
  email: { type: 'string', format: 'email' },
  role: { type: 'enum', values: ['admin', 'sales_executive', 'inventory_manager', 'accounts_executive'] },
  password: { type: 'string', minLength: 8, maxLength: 100 },
  employeeId: { type: 'string', label: 'Employee', optional: true },
  active: { type: 'boolean', optional: true },
};
