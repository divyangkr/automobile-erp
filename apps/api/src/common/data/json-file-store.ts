import { HttpException, Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { ConfigType } from '@nestjs/config';
import { copyFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { appConfig } from '../../config/configuration';
import { PostgresStore, type PgTransaction } from './postgres-store';

/** A request's all-or-nothing change: the PostgreSQL transaction, or with JSON files the collections as they were. */
interface Transaction {
  pg?: PgTransaction;
  before: Map<string, unknown[]>;
  open: boolean;
}

/**
 * Whether a failed request undoes its changes. Expected refusals (4xx, e.g. a wrong password counted before the 401)
 * keep what was written, as before; anything unexpected (5xx, a crash, a database error) undoes the whole request.
 */
export function undoes(error: unknown): boolean {
  return !(error instanceof HttpException && error.getStatus() < 500);
}

/**
 * Low-level JSON file access for the mock data layer.
 *
 * - Each collection is one file: `<runtimeDir>/<collection>.json`, holding an array of records.
 * - On first use a collection is copied from `<seedDir>/<collection>.json`, so the committed seed files never change.
 * - Collections are cached in memory after the first read.
 * - Changes to a collection run one at a time and are written atomically (temp file + rename).
 *
 * Only repositories use this class.
 *
 * With DATABASE_URL set it keeps records in PostgreSQL instead (PostgresStore); everything above then applies to the
 * database, and the JSON files are only read once, to fill each new table. The name stays for the repositories.
 * transaction() makes a request all-or-nothing in both modes.
 */
@Injectable()
export class JsonFileStore implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(JsonFileStore.name);
  private readonly cache = new Map<string, unknown[]>();
  private readonly queues = new Map<string, Promise<unknown>>();
  private readonly seedDir: string;
  private readonly runtimeDir: string;
  private readonly pg?: PostgresStore;
  private readonly current = new AsyncLocalStorage<Transaction>();

  constructor(@Inject(appConfig.KEY) config: ConfigType<typeof appConfig>) {
    this.seedDir = config.data.seedDir;
    this.runtimeDir = config.data.runtimeDir;
    if (config.data.databaseUrl) this.pg = new PostgresStore(config.data.databaseUrl, config.data.databasePoolSize ?? 10, this.seedDir, this.runtimeDir);
  }

  async onModuleInit(): Promise<void> {
    await this.pg?.check();
  }

  async onModuleDestroy(): Promise<void> {
    await this.pg?.close();
  }

  /**
   * Runs `work` all-or-nothing: if it fails unexpectedly (see undoes()), none of its changes are kept. Nested calls
   * join the outer one. Work it starts in the background and that outlives it runs outside it.
   */
  async transaction<R>(work: () => Promise<R>): Promise<R> {
    if (this.active()) return work();
    const tx: Transaction = { pg: this.pg ? await this.pg.begin() : undefined, before: new Map(), open: true };
    let result: R;
    try {
      result = await this.current.run(tx, work);
    } catch (error) {
      await this.end(tx, !undoes(error));
      throw error;
    }
    await this.end(tx, true);
    return result;
  }

  private active(): Transaction | undefined {
    const tx = this.current.getStore();
    return tx?.open ? tx : undefined;
  }

  private async end(tx: Transaction, keep: boolean): Promise<void> {
    tx.open = false;
    if (tx.pg) return this.pg!.finish(tx.pg, keep);
    if (keep) return;
    for (const [collection, records] of tx.before) {
      await this.enqueue(collection, () => this.save(collection, records));
      this.logger.warn(`Undid the changes to "${collection}"`);
    }
  }

  /** Returns a deep copy of every record, so callers cannot change the cache by accident. */
  read<T>(collection: string): Promise<T[]> {
    if (this.pg) return this.pg.read<T>(collection, this.active()?.pg);
    return this.enqueue(collection, async () => structuredClone(await this.load<T>(collection)));
  }

  /**
   * Runs `change` on the current records and saves what it returns.
   * Calls for the same collection never overlap, so concurrent requests cannot lose each other's changes.
   */
  mutate<T, R>(collection: string, change: (records: T[]) => { records: T[]; result: R }): Promise<R> {
    const tx = this.active();
    if (this.pg) return this.pg.mutate(collection, change, tx?.pg);
    return this.enqueue(collection, async () => {
      const current = await this.load<T>(collection);
      // Saving replaces the cached list rather than changing it, so this keeps the records as they were.
      if (tx && !tx.before.has(collection)) tx.before.set(collection, current);
      const { records, result } = change([...current]);
      await this.save(collection, records);
      return result;
    });
  }

  private enqueue<R>(collection: string, task: () => Promise<R>): Promise<R> {
    const previous = this.queues.get(collection) ?? Promise.resolve();
    const next = previous.then(task, task);
    // Keep the chain alive even if this task fails.
    this.queues.set(collection, next.catch(() => undefined));
    return next;
  }

  private async load<T>(collection: string): Promise<T[]> {
    const cached = this.cache.get(collection);
    if (cached) return cached as T[];

    const file = this.runtimeFile(collection);
    let text: string;
    try {
      text = await readFile(file, 'utf8');
    } catch (error) {
      if (!isNotFound(error)) throw error;
      text = await this.seed(collection);
    }

    const parsed: unknown = JSON.parse(text);
    if (!Array.isArray(parsed)) {
      throw new Error(`Data file ${file} must contain a JSON array`);
    }
    this.cache.set(collection, parsed);
    return parsed as T[];
  }

  private async seed(collection: string): Promise<string> {
    await mkdir(this.runtimeDir, { recursive: true });
    const seedFile = path.join(this.seedDir, `${collection}.json`);
    try {
      await copyFile(seedFile, this.runtimeFile(collection));
      this.logger.log(`Seeded "${collection}" from ${seedFile}`);
    } catch (error) {
      if (!isNotFound(error)) throw error;
      // No seed file: start with an empty collection.
      await writeFile(this.runtimeFile(collection), '[]\n', 'utf8');
      this.logger.warn(`No seed file for "${collection}"; starting empty`);
    }
    return readFile(this.runtimeFile(collection), 'utf8');
  }

  private async save(collection: string, records: unknown[]): Promise<void> {
    await mkdir(this.runtimeDir, { recursive: true });
    const file = this.runtimeFile(collection);
    const temp = `${file}.${process.pid}.tmp`;
    await writeFile(temp, `${JSON.stringify(records, null, 2)}\n`, 'utf8');
    await rename(temp, file);
    this.cache.set(collection, records);
  }

  private runtimeFile(collection: string): string {
    return path.join(this.runtimeDir, `${collection}.json`);
  }
}

function isNotFound(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === 'ENOENT';
}
