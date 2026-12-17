import { NotFoundException } from '@nestjs/common';
import type { BaseRecord, NewRecord } from '@erp/shared-types';
import { ValidationException } from '../validation/validation.exception';
import type { Repository } from './repository';

/**
 * Standard create/read/update/delete behaviour on top of a repository.
 * Entity services extend this and add business rules by overriding `checkReferences`
 * (or the CRUD methods) as modules are built.
 */
export abstract class CrudService<T extends BaseRecord> {
  /** Used in messages, e.g. "Customer". */
  protected abstract readonly entityName: string;

  constructor(protected readonly repository: Repository<T>) {}

  findAll(): Promise<T[]> {
    return this.repository.findAll();
  }

  async findOne(id: string): Promise<T> {
    const record = await this.repository.findById(id);
    if (!record) throw new NotFoundException(`${this.entityName} ${id} was not found`);
    return record;
  }

  async create(data: NewRecord<T>): Promise<T> {
    await this.checkReferences(data);
    return this.repository.create(data);
  }

  async update(id: string, changes: Partial<NewRecord<T>>): Promise<T> {
    await this.findOne(id);
    await this.checkReferences(changes);
    const updated = await this.repository.update(id, changes);
    if (!updated) throw new NotFoundException(`${this.entityName} ${id} was not found`);
    return updated;
  }

  async remove(id: string): Promise<void> {
    const deleted = await this.repository.delete(id);
    if (!deleted) throw new NotFoundException(`${this.entityName} ${id} was not found`);
  }

  /** Override to check that ids in `data` point at existing records. Only fields present in `data` are checked. */
  protected async checkReferences(_data: Partial<NewRecord<T>>): Promise<void> {}
}

/**
 * Throws a 400 for `field` if `id` is set and the repository has no record with it.
 * Example: await assertExists(this.customers, data.customerId, 'customerId', 'Customer');
 */
export async function assertExists<R extends BaseRecord>(
  repository: Repository<R>,
  id: string | undefined,
  field: string,
  entityName: string,
): Promise<void> {
  if (id === undefined) return;
  if (!(await repository.findById(id))) {
    throw ValidationException.forField(field, `${entityName} ${id} does not exist`);
  }
}
