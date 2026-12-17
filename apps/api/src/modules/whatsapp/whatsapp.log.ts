import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { WhatsAppMessageLog } from '@erp/shared-types';
import { JsonFileStore } from '../../common/data/json-file-store';

export type NewLogEntry = Omit<WhatsAppMessageLog, 'id' | 'createdAt' | 'updatedAt'>;

/**
 * One row per Twilio message: duplicate detection, delivery status and the 24-hour window. No message text (that is
 * in the conversation). Behind an interface so a database table can replace the JSON file.
 */
export interface WhatsAppLogStore {
  /** Logs an incoming message unless its SID is already logged, as one step. Undefined for a duplicate. */
  claimInbound(entry: NewLogEntry, at: Date): Promise<WhatsAppMessageLog | undefined>;
  add(entry: NewLogEntry, at: Date): Promise<WhatsAppMessageLog>;
  /** Changes the entry with this SID (or this ID); `change` returns it unchanged to skip. */
  update(match: { sid?: string; id?: string }, change: (entry: WhatsAppMessageLog) => WhatsAppMessageLog): Promise<WhatsAppMessageLog | undefined>;
  findByContact(contact: string): Promise<WhatsAppMessageLog[]>;
  findByConversation(conversationId: string): Promise<WhatsAppMessageLog[]>;
}

export const WHATSAPP_LOG = Symbol('WHATSAPP_LOG');

const COLLECTION = 'whatsapp-messages';

@Injectable()
export class JsonWhatsAppLogStore implements WhatsAppLogStore {
  constructor(private readonly store: JsonFileStore) {}

  claimInbound(entry: NewLogEntry, at: Date): Promise<WhatsAppMessageLog | undefined> {
    return this.store.mutate<WhatsAppMessageLog, WhatsAppMessageLog | undefined>(COLLECTION, (records) => {
      if (records.some((r) => r.direction === 'inbound' && r.sid === entry.sid)) return { records, result: undefined };
      const row = record(entry, at);
      return { records: [...records, row], result: structuredClone(row) };
    });
  }

  add(entry: NewLogEntry, at: Date): Promise<WhatsAppMessageLog> {
    return this.store.mutate<WhatsAppMessageLog, WhatsAppMessageLog>(COLLECTION, (records) => {
      const row = record(entry, at);
      return { records: [...records, row], result: structuredClone(row) };
    });
  }

  update(match: { sid?: string; id?: string }, change: (entry: WhatsAppMessageLog) => WhatsAppMessageLog): Promise<WhatsAppMessageLog | undefined> {
    return this.store.mutate<WhatsAppMessageLog, WhatsAppMessageLog | undefined>(COLLECTION, (records) => {
      const index = records.findIndex((r) => (match.id ? r.id === match.id : !!match.sid && r.sid === match.sid));
      if (index < 0) return { records, result: undefined };
      const copy = [...records];
      copy[index] = change(structuredClone(records[index]));
      return { records: copy, result: structuredClone(copy[index]) };
    });
  }

  async findByContact(contact: string): Promise<WhatsAppMessageLog[]> {
    return (await this.store.read<WhatsAppMessageLog>(COLLECTION)).filter((r) => r.contact === contact);
  }

  async findByConversation(conversationId: string): Promise<WhatsAppMessageLog[]> {
    return (await this.store.read<WhatsAppMessageLog>(COLLECTION)).filter((r) => r.conversationId === conversationId);
  }
}

function record(entry: NewLogEntry, at: Date): WhatsAppMessageLog {
  const time = at.toISOString();
  return { id: `WAM-${randomUUID()}`, createdAt: time, updatedAt: time, ...entry };
}
