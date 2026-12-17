import { Injectable } from '@nestjs/common';
import type { Role } from '@erp/shared-types';
import { JsonFileStore } from '../../common/data/json-file-store';
import { JsonRepository } from '../../common/data/json-repository';

/** Roles and their permissions (mock-data/roles.json). Read-only through the API. */
@Injectable()
export class RolesRepository extends JsonRepository<Role> {
  constructor(store: JsonFileStore) {
    super(store, { collection: 'roles', idPrefix: 'ROLE' });
  }
}
