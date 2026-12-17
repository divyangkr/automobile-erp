import type { CreateTestDriveRequest, TestDriveStatus, UpdateTestDriveRequest } from '@erp/shared-types';
import type { Schema } from '../../common/validation/schema';

const STATUSES: readonly TestDriveStatus[] = ['scheduled', 'completed', 'cancelled'];

export const createTestDriveSchema: Schema<CreateTestDriveRequest> = {
  leadId: { type: 'string', label: 'Lead', optional: true },
  customerId: { type: 'string', label: 'Customer', optional: true },
  vehicleId: { type: 'string', label: 'Vehicle' },
  scheduledOn: { type: 'string', format: 'date', label: 'Date' },
  scheduledTime: { type: 'string', format: 'time', label: 'Time' },
  salesExecutiveId: { type: 'string', label: 'Sales executive' },
};

export const updateTestDriveSchema: Schema<UpdateTestDriveRequest> = {
  vehicleId: { type: 'string', label: 'Vehicle', optional: true },
  scheduledOn: { type: 'string', format: 'date', label: 'Date', optional: true },
  scheduledTime: { type: 'string', format: 'time', label: 'Time', optional: true },
  salesExecutiveId: { type: 'string', label: 'Sales executive', optional: true },
  status: { type: 'enum', values: STATUSES, optional: true },
  feedback: { type: 'string', maxLength: 1000, optional: true },
  rating: { type: 'number', integer: true, min: 1, max: 5, optional: true },
};

export interface TestDriveQuery {
  status?: TestDriveStatus;
  leadId?: string;
  /** Test drives with the customer directly or with any of the customer's leads. */
  customerId?: string;
}

export const testDriveQuerySchema: Schema<TestDriveQuery> = {
  status: { type: 'enum', values: STATUSES, optional: true },
  leadId: { type: 'string', optional: true },
  customerId: { type: 'string', optional: true },
};
