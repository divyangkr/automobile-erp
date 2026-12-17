import type { AiChatRequest, AiTestRequest } from '@erp/shared-types';
import type { Schema } from '../../common/validation/schema';

export const MAX_MESSAGE_LENGTH = 4000;

export const aiTestSchema: Schema<AiTestRequest> = {
  message: { type: 'string', minLength: 1, maxLength: MAX_MESSAGE_LENGTH },
};

export const aiChatSchema: Schema<AiChatRequest> = {
  message: { type: 'string', minLength: 1, maxLength: MAX_MESSAGE_LENGTH },
  agentId: { type: 'string', maxLength: 40, optional: true, label: 'Assistant' },
};
