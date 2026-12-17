import type {
  CompleteFollowUpRequest,
  CreateFollowUpRequest,
  FollowUpChannel,
  FollowUpKind,
  FollowUpStatus,
  UpdateFollowUpRequest,
} from '@erp/shared-types';
import type { Schema } from '../../common/validation/schema';

const CHANNELS: readonly FollowUpChannel[] = ['call', 'whatsapp', 'email', 'visit'];
const KINDS: readonly FollowUpKind[] = ['follow_up', 'todo'];

export const createFollowUpSchema: Schema<CreateFollowUpRequest> = {
  kind: { type: 'enum', values: KINDS, label: 'Type', optional: true },
  leadId: { type: 'string', label: 'Lead', optional: true },
  customerId: { type: 'string', label: 'Customer', optional: true },
  dueOn: { type: 'string', format: 'date', label: 'Due date' },
  channel: { type: 'enum', values: CHANNELS },
  purpose: { type: 'string', maxLength: 300, optional: true },
  assignedToId: { type: 'string', label: 'Sales executive', optional: true },
};

export const updateFollowUpSchema: Schema<UpdateFollowUpRequest> = {
  dueOn: { type: 'string', format: 'date', label: 'Due date', optional: true },
  channel: { type: 'enum', values: CHANNELS, optional: true },
  purpose: { type: 'string', maxLength: 300, optional: true },
  assignedToId: { type: 'string', label: 'Sales executive', optional: true },
  status: { type: 'enum', values: ['pending', 'cancelled'], optional: true },
};

export const completeFollowUpSchema: Schema<CompleteFollowUpRequest> = {
  outcome: { type: 'string', minLength: 2, maxLength: 1000 },
  completedOn: { type: 'string', format: 'date', label: 'Completed on', optional: true },
  nextFollowUpOn: { type: 'string', format: 'date', label: 'Next follow-up date', optional: true },
};

export type FollowUpWhen = 'overdue' | 'today' | 'upcoming';

export interface FollowUpQuery {
  status?: FollowUpStatus;
  /** Pending follow-ups by due date relative to today (India time). */
  when?: FollowUpWhen;
  leadId?: string;
  /** Follow-ups with the customer directly or with any of the customer's leads. */
  customerId?: string;
  assignedToId?: string;
}

export const followUpQuerySchema: Schema<FollowUpQuery> = {
  status: { type: 'enum', values: ['pending', 'completed', 'cancelled'], optional: true },
  when: { type: 'enum', values: ['overdue', 'today', 'upcoming'], optional: true },
  leadId: { type: 'string', optional: true },
  customerId: { type: 'string', optional: true },
  assignedToId: { type: 'string', optional: true },
};
