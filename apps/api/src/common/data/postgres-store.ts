import { ConflictException, Logger } from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Pool, type PoolClient } from 'pg';
import { FieldConflictException } from '../validation/validation.exception';
import { ruleNamed, UNIQUE_RULES } from './postgres-rules';

/** A transaction a request is running: its connection, until it commits or rolls back. */
export interface PgTransaction {
  client: PoolClient;
  open: boolean;
}

/**
 * Records in PostgreSQL. Each collection is a table: the record's ID, the whole record as JSON (`data`), and the order
 * records were added (`seq`). Reads and changes work as with the JSON files (a change gets every record and returns
 * the new list), so repositories do not change; only what differs is written.
 *
 * - Changes to one collection run one at a time (a lock per collection, held until the transaction ends).
 * - Inside a request's transaction (JsonFileStore.transaction) reads and changes use its connection.
 * - A table is created on first use and filled from the runtime JSON file if there is one, otherwise the seed file,
 *   so moving to PostgreSQL copies the existing data across once.
 * - UNIQUE_RULES are added as unique indexes; breaking one is a 409 on its field.
 */
export class PostgresStore {
  private readonly logger = new Logger(PostgresStore.name);
  private readonly pool: Pool;
  private readonly ready = new Map<string, Promise<void>>();

  constructor(
    url: string,
    poolSize: number,
    private readonly seedDir: string,
    private readonly runtimeDir: string,
  ) {
    this.pool = new Pool({ connectionString: url, max: poolSize, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000 });
    this.pool.on('error', (error) => this.logger.error(`Idle connection failed: ${error.message}`));
  }

  async check(): Promise<void> {
    await this.pool.query('SELECT 1');
    this.logger.log('Using PostgreSQL for records');
  }

  close(): Promise<void> {
    return this.pool.end();
  }

  /** Starts a transaction on its own connection. Commit with finish(). */
  async begin(): Promise<PgTransaction> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
    } catch (error) {
      client.release(true);
      throw error;
    }
    return { client, open: true };
  }

  async finish(tx: PgTransaction, commit: boolean): Promise<void> {
    tx.open = false;
    try {
      await tx.client.query(commit ? 'COMMIT' : 'ROLLBACK');
      tx.client.release();
    } catch (error) {
      tx.client.release(true);
      throw error;
    }
  }

  async read<T>(collection: string, tx?: PgTransaction): Promise<T[]> {
    await this.ensure(collection);
    const { rows } = await (tx?.client ?? this.pool).query<{ data: T }>(`SELECT data FROM ${table(collection)} ORDER BY seq`);
    return rows.map((r) => r.data);
  }

  async mutate<T, R>(collection: string, change: (records: T[]) => { records: T[]; result: R }, tx?: PgTransaction): Promise<R> {
    await this.ensure(collection);
    const run = async (client: PoolClient) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`records:${collection}`]);
      const { rows } = await client.query<{ data: T }>(`SELECT data FROM ${table(collection)} ORDER BY seq`);
      const current = rows.map((r) => r.data);
      const { records, result } = change([...current]);
      await this.write(client, collection, current, records);
      return result;
    };
    if (tx) return run(tx.client);
    const own = await this.begin();
    try {
      const result = await run(own.client);
      await this.finish(own, true);
      return result;
    } catch (error) {
      await this.finish(own, false).catch(() => undefined);
      throw error;
    }
  }

  /** Writes what changed between `before` and `after`: new, changed and removed records, by ID. */
  private async write(client: PoolClient, collection: string, before: unknown[], after: unknown[]): Promise<void> {
    const old = new Map(before.map((r) => [idOf(r, collection), canonical(r)]));
    const seen = new Set<string>();
    const added: unknown[] = [];
    try {
      for (const record of after) {
        const id = idOf(record, collection);
        if (seen.has(id)) throw new Error(`Two records in "${collection}" have the ID ${id}`);
        seen.add(id);
        const was = old.get(id);
        if (was === undefined) added.push(record);
        else if (was !== canonical(record)) await client.query(`UPDATE ${table(collection)} SET data = $2::jsonb WHERE id = $1`, [id, JSON.stringify(record)]);
      }
      const removed = [...old.keys()].filter((id) => !seen.has(id));
      if (removed.length > 0) await client.query(`DELETE FROM ${table(collection)} WHERE id = ANY($1::text[])`, [removed]);
      if (added.length > 0) await insertAll(client, collection, added);
    } catch (error) {
      throw conflictFor(error);
    }
  }

  /** Creates the collection's table on first use, copying its records across, then its unique rules. */
  private ensure(collection: string): Promise<void> {
    let ready = this.ready.get(collection);
    if (!ready) {
      ready = this.create(collection).catch((error: unknown) => {
        this.ready.delete(collection);
        throw error;
      });
      this.ready.set(collection, ready);
    }
    return ready;
  }

  private async create(collection: string): Promise<void> {
    const tx = await this.begin();
    try {
      await tx.client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`schema:${collection}`]);
      const { rows } = await tx.client.query<{ name: string | null }>('SELECT to_regclass($1) AS name', [table(collection)]);
      if (!rows[0].name) {
        await tx.client.query(`CREATE TABLE ${table(collection)} (id text PRIMARY KEY, seq bigserial NOT NULL, data jsonb NOT NULL)`);
        const { records, source } = await this.initialRecords(collection);
        if (records.length > 0) await insertAll(tx.client, collection, records);
        this.logger.log(`Created "${collection}" with ${records.length} records from ${source}`);
      }
      await this.finish(tx, true);
    } catch (error) {
      await this.finish(tx, false).catch(() => undefined);
      throw error;
    }
    for (const rule of UNIQUE_RULES[collection] ?? []) {
      try {
        await this.pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS "${rule.name}" ON ${table(collection)} (${rule.value})${rule.where ? ` WHERE ${rule.where}` : ''}`);
      } catch (error) {
        // Existing records break the rule: keep working, and say so.
        this.logger.error(`Rule ${rule.name} not added: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }

  private async initialRecords(collection: string): Promise<{ records: unknown[]; source: string }> {
    for (const dir of [this.runtimeDir, this.seedDir]) {
      const file = path.join(dir, `${collection}.json`);
      try {
        const parsed: unknown = JSON.parse(await readFile(file, 'utf8'));
        if (!Array.isArray(parsed)) throw new Error(`Data file ${file} must contain a JSON array`);
        return { records: parsed, source: file };
      } catch (error) {
        if ((error as { code?: string }).code !== 'ENOENT') throw error;
      }
    }
    return { records: [], source: 'nothing (no data file)' };
  }
}

/** Adds records in order, in one statement. */
async function insertAll(client: PoolClient, collection: string, records: unknown[]): Promise<void> {
  for (const r of records) idOf(r, collection);
  await client.query(
    `INSERT INTO ${table(collection)} (id, data) SELECT e->>'id', e FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY AS x(e, n) ORDER BY n`,
    [JSON.stringify(records)],
  );
}

/** A collection's table, quoted ("purchase-orders"). Names come from code, never from requests. */
export function table(collection: string): string {
  if (!/^[a-z][a-z0-9-]*$/.test(collection)) throw new Error(`Invalid collection name "${collection}"`);
  return `"${collection}"`;
}

function idOf(record: unknown, collection: string): string {
  const id = (record as { id?: unknown } | null)?.id;
  if (typeof id !== 'string' || id === '') throw new Error(`A record in "${collection}" has no ID`);
  return id;
}

/** The record as JSON with keys sorted, to tell whether it changed (PostgreSQL does not keep key order). */
export function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : v,
  );
}

/** A broken unique rule as a 409 on its field; anything else unchanged. */
export function conflictFor(error: unknown): unknown {
  const pg = error as { code?: string; constraint?: string };
  if (pg?.code !== '23505') return error;
  const rule = ruleNamed(pg.constraint);
  return rule ? new FieldConflictException(rule.field, rule.message) : new ConflictException('This record clashes with another one');
}
