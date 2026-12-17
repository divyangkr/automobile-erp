import type { Customer, NewRecord } from '@erp/shared-types';
import type { Schema } from '../../common/validation/schema';

export const customerSchema: Schema<NewRecord<Customer>> = {
  fullName: { type: 'string', minLength: 2, maxLength: 100 },
  phone: { type: 'string', format: 'phone' },
  email: { type: 'string', format: 'email', optional: true },
  address: { type: 'string', maxLength: 200, optional: true },
  city: { type: 'string', maxLength: 60, optional: true },
};

export interface CustomerQuery {
  search?: string;
}

export const customerQuerySchema: Schema<CustomerQuery> = {
  search: { type: 'string', maxLength: 100, optional: true },
};
