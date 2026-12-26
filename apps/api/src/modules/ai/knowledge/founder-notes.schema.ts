import type { CreateFounderNoteRequest, FounderNoteKind, FounderNoteSearch, UpdateFounderNoteRequest } from '@erp/shared-types';
import type { Schema } from '../../../common/validation/schema';

const KINDS: readonly FounderNoteKind[] = ['core', 'advice', 'example'];

export const createFounderNoteSchema: Schema<CreateFounderNoteRequest> = {
  kind: { type: 'enum', values: KINDS, label: 'Type' },
  title: { type: 'string', minLength: 2, maxLength: 100 },
  text: { type: 'string', minLength: 2, maxLength: 3000, label: 'Note' },
  question: { type: 'string', maxLength: 500, label: 'What the customer said', optional: true },
  conversationId: { type: 'string', maxLength: 60, optional: true },
};

export const updateFounderNoteSchema: Schema<UpdateFounderNoteRequest> = {
  title: { type: 'string', minLength: 2, maxLength: 100, optional: true },
  text: { type: 'string', minLength: 2, maxLength: 3000, label: 'Note', optional: true },
  question: { type: 'string', maxLength: 500, label: 'What the customer said', optional: true },
};

export const founderNoteSearchSchema: Schema<FounderNoteSearch> = {
  text: { type: 'string', minLength: 2, maxLength: 1000, label: 'Question' },
};
