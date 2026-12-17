import type { BaseRecord, NewRecord } from '@erp/shared-types';

/**
 * Data-access contract used by every service. The current implementation
 * reads and writes JSON files (JsonRepository); a PostgreSQL implementation
 * only needs to satisfy this interface, so services and controllers stay as they are.
 */
export interface Repository<T extends BaseRecord> {
  findAll(): Promise<T[]>;
  findById(id: string): Promise<T | undefined>;
  /** Assigns `id`, `createdAt` and `updatedAt`. */
  create(data: NewRecord<T>): Promise<T>;
  /** Applies the given fields; a field set to `undefined` is removed. Returns undefined if no record has the id. */
  update(id: string, changes: Partial<NewRecord<T>>): Promise<T | undefined>;
  /** Returns false if no record has the id. */
  delete(id: string): Promise<boolean>;
}
