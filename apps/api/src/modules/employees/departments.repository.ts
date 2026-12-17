import { Injectable } from '@nestjs/common';
import type { Department } from '@erp/shared-types';
import { JsonFileStore } from '../../common/data/json-file-store';
import { JsonRepository } from '../../common/data/json-repository';

@Injectable()
export class DepartmentsRepository extends JsonRepository<Department> {
  constructor(store: JsonFileStore) {
    super(store, { collection: 'departments', idPrefix: 'DEP' });
  }
}
