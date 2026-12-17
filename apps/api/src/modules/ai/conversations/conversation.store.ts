import { Injectable } from '@nestjs/common';
import type { Conversation, ConversationChannel } from '@erp/shared-types';
import { JsonFileStore } from '../../../common/data/json-file-store';

/**
 * Where conversations are kept. The service depends only on this interface, so the JSON file below can be swapped
 * for a database table (e.g. PostgreSQL) without changing it.
 */
export interface ConversationStore {
  create(conversation: Conversation): Promise<Conversation>;
  findById(id: string): Promise<Conversation | undefined>;
  /** Every conversation the ERP user owns, in no particular order. */
  findByUser(userId: string): Promise<Conversation[]>;
  /** Every conversation on a channel; with `contact`, only that customer's. */
  findByChannel(channel: ConversationChannel, contact?: string): Promise<Conversation[]>;
  /**
   * Changes one conversation as a single step: no other change to it can run in between. `change` may throw to
   * cancel, and then nothing is saved. Undefined when there is no such conversation.
   */
  update(id: string, change: (current: Conversation) => Conversation): Promise<Conversation | undefined>;
}

export const CONVERSATION_STORE = Symbol('CONVERSATION_STORE');

const COLLECTION = 'ai-conversations';

/** Conversations in the JSON store (ai-conversations.json), on the same file store as the ERP modules. */
@Injectable()
export class JsonConversationStore implements ConversationStore {
  constructor(private readonly store: JsonFileStore) {}

  async create(conversation: Conversation): Promise<Conversation> {
    return this.store.mutate<Conversation, Conversation>(COLLECTION, (records) => ({
      records: [...records, conversation],
      result: structuredClone(conversation),
    }));
  }

  async findById(id: string): Promise<Conversation | undefined> {
    return (await this.store.read<Conversation>(COLLECTION)).find((c) => c.id === id);
  }

  async findByUser(userId: string): Promise<Conversation[]> {
    return (await this.store.read<Conversation>(COLLECTION)).filter((c) => c.userId === userId);
  }

  async findByChannel(channel: ConversationChannel, contact?: string): Promise<Conversation[]> {
    return (await this.store.read<Conversation>(COLLECTION)).filter((c) => c.channel === channel && (contact === undefined || c.contact === contact));
  }

  async update(id: string, change: (current: Conversation) => Conversation): Promise<Conversation | undefined> {
    return this.store.mutate<Conversation, Conversation | undefined>(COLLECTION, (records) => {
      const index = records.findIndex((c) => c.id === id);
      if (index < 0) return { records, result: undefined };
      const next = change(structuredClone(records[index]));
      const copy = [...records];
      copy[index] = next;
      return { records: copy, result: structuredClone(next) };
    });
  }
}
