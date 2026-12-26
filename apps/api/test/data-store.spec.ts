import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { BadRequestException, ConflictException, InternalServerErrorException } from '@nestjs/common';
import type { BaseRecord } from '@erp/shared-types';
import { JsonFileStore, undoes } from '../src/common/data/json-file-store';
import { JsonRepository } from '../src/common/data/json-repository';
import { ruleNamed, UNIQUE_RULES } from '../src/common/data/postgres-rules';
import { canonical, conflictFor, PostgresStore, table } from '../src/common/data/postgres-store';
import { FieldConflictException } from '../src/common/validation/validation.exception';
import { makeTempDir, testConfig } from './helpers';

interface Note extends BaseRecord {
  title: string;
}

describe('data store: all-or-nothing requests (JSON files)', () => {
  let runtimeDir: string;
  let cleanup: () => Promise<void>;
  before(async () => ({ dir: runtimeDir, cleanup } = await makeTempDir()));
  after(() => cleanup());

  const setup = () => {
    const store = new JsonFileStore(testConfig({ runtimeDir }));
    return { store, notes: new JsonRepository<Note>(store, { collection: 'tx-notes', idPrefix: 'N' }), others: new JsonRepository<Note>(store, { collection: 'tx-others', idPrefix: 'O' }) };
  };

  it('keeps every change when the work succeeds', async () => {
    const { store, notes, others } = setup();
    await store.transaction(async () => {
      await notes.create({ title: 'a' });
      await others.create({ title: 'b' });
    });
    assert.equal((await notes.findAll()).length, 1);
    assert.equal((await others.findAll()).length, 1);
  });

  it('undoes changes to every collection when the work fails unexpectedly', async () => {
    const { store, notes, others } = setup();
    const before = [(await notes.findAll()).length, (await others.findAll()).length];
    await assert.rejects(
      store.transaction(async () => {
        await notes.create({ title: 'half' });
        await others.update((await others.findAll())[0].id, { title: 'changed' });
        throw new Error('crash halfway');
      }),
      /crash halfway/,
    );
    assert.deepEqual([(await notes.findAll()).length, (await others.findAll()).length], before);
    assert.equal((await others.findAll())[0].title, 'b');
    // From disk too, not just the cache.
    const fresh = setup();
    assert.equal((await fresh.notes.findAll()).length, before[0]);
  });

  it('keeps changes made before an expected refusal (4xx)', async () => {
    const { store, notes } = setup();
    const count = (await notes.findAll()).length;
    await assert.rejects(
      store.transaction(async () => {
        await notes.create({ title: 'counted' });
        throw new BadRequestException('no');
      }),
    );
    assert.equal((await notes.findAll()).length, count + 1);
  });

  it('nested transactions join the outer one', async () => {
    const { store, notes } = setup();
    const count = (await notes.findAll()).length;
    await assert.rejects(
      store.transaction(async () => {
        await store.transaction(() => notes.create({ title: 'inner' }));
        throw new Error('outer fails');
      }),
    );
    assert.equal((await notes.findAll()).length, count);
  });

  it('undoes on 5xx and unknown errors, not on 4xx', () => {
    assert.equal(undoes(new Error('x')), true);
    assert.equal(undoes(new InternalServerErrorException()), true);
    assert.equal(undoes(new ConflictException()), false);
  });
});

describe('data store: PostgreSQL helpers', () => {
  it('canonical ignores key order and undefined values', () => {
    assert.equal(canonical({ b: 1, a: { d: 2, c: [3, { f: 1, e: 2 }] }, u: undefined }), canonical({ a: { c: [3, { e: 2, f: 1 }], d: 2 }, b: 1 }));
    assert.notEqual(canonical({ a: [1, 2] }), canonical({ a: [2, 1] }));
  });

  it('table names are quoted and checked', () => {
    assert.equal(table('purchase-orders'), '"purchase-orders"');
    assert.throws(() => table('x"; DROP TABLE users; --'));
  });

  it('a broken unique rule becomes 409 on its field', () => {
    const error = conflictFor({ code: '23505', constraint: 'bookings_one_active_per_vehicle' });
    assert.ok(error instanceof FieldConflictException);
    assert.deepEqual((error.getResponse() as { details: unknown[] }).details, [{ field: 'vehicleId', message: 'This car is already allotted to another booking' }]);
    assert.ok(conflictFor({ code: '23505', constraint: 'other' }) instanceof ConflictException);
    const plain = new Error('x');
    assert.equal(conflictFor(plain), plain);
  });

  it('rule names are unique, and each collection has its own', () => {
    const names = Object.values(UNIQUE_RULES).flat().map((r) => r.name);
    assert.equal(new Set(names).size, names.length);
    assert.equal(ruleNamed('invoices_one_active_per_booking')?.field, 'bookingId');
  });
});

/** Against a real database: set TEST_DATABASE_URL (an empty, throwaway database) to run it. */
const url = process.env.TEST_DATABASE_URL;
describe('data store: PostgreSQL', { skip: url ? false : 'TEST_DATABASE_URL not set' }, () => {
  const suffix = Date.now().toString(36);
  const notes = `test-notes-${suffix}`;
  let seedDir: string;
  let pg: PostgresStore;
  const cleanups: Array<() => Promise<void>> = [];

  before(async () => {
    const seed = await makeTempDir();
    cleanups.push(seed.cleanup);
    seedDir = seed.dir;
    await writeFile(path.join(seedDir, `${notes}.json`), JSON.stringify([{ id: 'N-1', title: 'seeded' }, { id: 'N-2', title: 'second' }]));
    pg = new PostgresStore(url!, 3, seedDir, path.join(seedDir, 'none'));
    await pg.check();
  });

  after(async () => {
    const tx = await pg.begin();
    await tx.client.query(`DROP TABLE IF EXISTS ${table(notes)}`);
    await pg.finish(tx, true);
    await pg.close();
    for (const c of cleanups) await c();
  });

  it('fills a new table from the data file, in order', async () => {
    assert.deepEqual(await pg.read(notes), [{ id: 'N-1', title: 'seeded' }, { id: 'N-2', title: 'second' }]);
  });

  it('writes only what changed: adds, updates and removes', async () => {
    await pg.mutate<{ id: string; title: string }, void>(notes, (rows) => ({ records: [...rows.filter((r) => r.id !== 'N-2').map((r) => ({ ...r, title: 'changed' })), { id: 'N-3', title: 'new' }], result: undefined }));
    assert.deepEqual(await pg.read(notes), [{ id: 'N-1', title: 'changed' }, { id: 'N-3', title: 'new' }]);
  });

  it('a rolled-back transaction leaves nothing behind; a committed one keeps it', async () => {
    const tx = await pg.begin();
    await pg.mutate<{ id: string }, void>(notes, (rows) => ({ records: [...rows, { id: 'N-9' }], result: undefined }), tx);
    assert.equal((await pg.read(notes, tx)).length, 3, 'visible inside the transaction');
    assert.equal((await pg.read(notes)).length, 2, 'not outside it');
    await pg.finish(tx, false);
    assert.equal((await pg.read(notes)).length, 2);
  });

  it('changes to one collection wait for each other', async () => {
    await Promise.all(
      Array.from({ length: 5 }, (_, i) => pg.mutate<{ id: string }, void>(notes, (rows) => ({ records: [...rows, { id: `P-${i}` }], result: undefined }))),
    );
    assert.equal((await pg.read(notes)).length, 7);
  });
});
