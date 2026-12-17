import type { BaseRecord, NewRecord } from '@erp/shared-types';
import type { JsonFileStore } from './json-file-store';
import type { Repository } from './repository';

export interface JsonRepositoryOptions {
  /** File name without extension, e.g. "customers". */
  collection: string;
  /** Prefix for generated ids, e.g. "CUS" gives "CUS-0007". */
  idPrefix: string;
}

const ID_DIGITS = 4;

/**
 * Repository backed by one JSON file. Extend it per entity:
 *
 *   @Injectable()
 *   export class CustomersRepository extends JsonRepository<Customer> {
 *     constructor(store: JsonFileStore) { super(store, { collection: 'customers', idPrefix: 'CUS' }); }
 *   }
 */
export class JsonRepository<T extends BaseRecord> implements Repository<T> {
  constructor(
    protected readonly store: JsonFileStore,
    protected readonly options: JsonRepositoryOptions,
  ) {}

  findAll(): Promise<T[]> {
    return this.store.read<T>(this.options.collection);
  }

  async findById(id: string): Promise<T | undefined> {
    const records = await this.findAll();
    return records.find((record) => record.id === id);
  }

  create(data: NewRecord<T>): Promise<T> {
    return this.store.mutate<T, T>(this.options.collection, (records) => {
      const now = new Date().toISOString();
      const record = { id: this.nextId(records), ...stripUndefined(data), createdAt: now, updatedAt: now } as T;
      return { records: [...records, record], result: record };
    });
  }

  update(id: string, changes: Partial<NewRecord<T>>): Promise<T | undefined> {
    return this.store.mutate<T, T | undefined>(this.options.collection, (records) => {
      const index = records.findIndex((record) => record.id === id);
      if (index === -1) return { records, result: undefined };
      const existing = records[index] as T;
      const updated = stripUndefined({
        ...existing,
        ...changes,
        id: existing.id,
        createdAt: existing.createdAt,
        updatedAt: new Date().toISOString(),
      }) as T;
      const next = [...records];
      next[index] = updated;
      return { records: next, result: updated };
    });
  }

  delete(id: string): Promise<boolean> {
    return this.store.mutate<T, boolean>(this.options.collection, (records) => {
      const next = records.filter((record) => record.id !== id);
      return { records: next, result: next.length !== records.length };
    });
  }

  /** Next id after the highest existing number with this prefix: CUS-0006 → CUS-0007. */
  private nextId(records: T[]): string {
    const prefix = `${this.options.idPrefix}-`;
    const highest = records.reduce((max, record) => {
      if (!record.id.startsWith(prefix)) return max;
      const n = Number(record.id.slice(prefix.length));
      return Number.isInteger(n) && n > max ? n : max;
    }, 0);
    return `${prefix}${String(highest + 1).padStart(ID_DIGITS, '0')}`;
  }
}

function stripUndefined<V extends object>(value: V): V {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as V;
}
