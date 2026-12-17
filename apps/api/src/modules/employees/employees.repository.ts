import { Injectable } from '@nestjs/common';
import type { Employee } from '@erp/shared-types';
import { JsonFileStore } from '../../common/data/json-file-store';
import { JsonRepository } from '../../common/data/json-repository';

@Injectable()
export class EmployeesRepository extends JsonRepository<Employee> {
  constructor(store: JsonFileStore) {
    super(store, { collection: 'employees', idPrefix: 'EMP' });
  }
}
