import type { WhatsAppReplyRequest, WhatsAppTemplateRequest } from '@erp/shared-types';
import type { Schema } from '../../common/validation/schema';
import { MAX_MESSAGE_LENGTH } from '../ai/ai.schema';

export const whatsappReplySchema: Schema<WhatsAppReplyRequest> = {
  message: { type: 'string', minLength: 1, maxLength: MAX_MESSAGE_LENGTH },
};

export const whatsappTemplateSchema: Schema<WhatsAppTemplateRequest> = {
  contentSid: { type: 'string', minLength: 34, maxLength: 34, label: 'Content SID' },
  variables: { type: 'list', maxItems: 10, maxLength: 200, optional: true },
};
