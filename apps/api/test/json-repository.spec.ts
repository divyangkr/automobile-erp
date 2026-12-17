import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import type { BaseRecord } from '@erp/shared-types';
import { JsonFileStore } from '../src/common/data/json-file-store';
import { JsonRepository } from '../src/common/data/json-repository';
import { makeTempDir, testConfig } from './helpers';

interface Note extends BaseRecord {
  title: string;
  body?: string;
}

describe('JsonRepository', () => {
  let seedDir: string;
  let runtimeDir: string;
  const cleanups: Array<() => Promise<void>> = [];

  before(async () => {
    const seed = await makeTempDir();
    const runtime = await makeTempDir();
    cleanups.push(seed.cleanup, runtime.cleanup);
    seedDir = seed.dir;
    runtimeDir = runtime.dir;
    const seeded: Note[] = [{ id: 'NOTE-0003', title: 'Seeded', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }];
    await writeFile(path.join(seedDir, 'notes.json'), JSON.stringify(seeded));
  });

  after(async () => {
    for (const cleanup of cleanups) await cleanup();
  });

  const makeRepo = () =>
    new JsonRepository<Note>(new JsonFileStore(testConfig({ seedDir, runtimeDir })), { collection: 'notes', idPrefix: 'NOTE' });

  it('reads seed data and copies it to the runtime folder', async () => {
    const repo = makeRepo();
    const all = await repo.findAll();
    assert.equal(all.length, 1);
    assert.equal((await repo.findById('NOTE-0003'))?.title, 'Seeded');
    const runtime = JSON.parse(await readFile(path.join(runtimeDir, 'notes.json'), 'utf8')) as Note[];
    assert.equal(runtime.length, 1);
  });

  it('creates, updates and deletes, persisting to disk without touching the seed file', async () => {
    const repo = makeRepo();
    const created = await repo.create({ title: 'New', body: 'Hello' });
    assert.equal(created.id, 'NOTE-0004', 'ids continue from the highest existing number');
    assert.ok(created.createdAt && created.updatedAt);

    const updated = await repo.update(created.id, { title: 'Renamed', body: undefined });
    assert.equal(updated?.title, 'Renamed');
    assert.equal(updated?.body, undefined, 'undefined removes a field');
    assert.equal(updated?.createdAt, created.createdAt);

    assert.equal(await repo.update('NOTE-9999', { title: 'x' }), undefined);
    assert.equal(await repo.delete(created.id), true);
    assert.equal(await repo.delete(created.id), false);

    // A fresh store (as after a restart) sees the saved state.
    assert.equal((await makeRepo().findAll()).length, 1);
    const seed = JSON.parse(await readFile(path.join(seedDir, 'notes.json'), 'utf8')) as Note[];
    assert.equal(seed.length, 1, 'seed file unchanged');
  });

  it('does not lose writes made concurrently', async () => {
    const repo = makeRepo();
    const created = await Promise.all(Array.from({ length: 10 }, (_, i) => repo.create({ title: `Parallel ${i}` })));
    assert.equal(new Set(created.map((n) => n.id)).size, 10, 'every id is unique');
    assert.equal((await makeRepo().findAll()).length, 11);
  });

  it('returns copies, so callers cannot change stored data by accident', async () => {
    const repo = makeRepo();
    const first = await repo.findAll();
    first.pop();
    assert.equal((await repo.findAll()).length, 11);
  });

  it('starts empty when there is no seed file', async () => {
    const repo = new JsonRepository<Note>(new JsonFileStore(testConfig({ seedDir, runtimeDir })), { collection: 'missing', idPrefix: 'M' });
    assert.deepEqual(await repo.findAll(), []);
  });
});
