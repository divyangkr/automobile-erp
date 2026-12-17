import type { ConversationMessageRequest, CreateConversationRequest } from '@erp/shared-types';
import type { Schema } from '../../../common/validation/schema';
import { MAX_MESSAGE_LENGTH } from '../ai.schema';

export const createConversationSchema: Schema<CreateConversationRequest> = {
  agentId: { type: 'string', maxLength: 40, optional: true, label: 'Assistant' },
  message: { type: 'string', minLength: 1, maxLength: MAX_MESSAGE_LENGTH, optional: true },
  customerId: { type: 'string', maxLength: 20, optional: true, label: 'Customer' },
  leadId: { type: 'string', maxLength: 20, optional: true, label: 'Lead' },
};

export const conversationMessageSchema: Schema<ConversationMessageRequest> = {
  message: { type: 'string', minLength: 1, maxLength: MAX_MESSAGE_LENGTH },
};
