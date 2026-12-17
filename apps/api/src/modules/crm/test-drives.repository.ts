import { Injectable } from '@nestjs/common';
import type { TestDrive } from '@erp/shared-types';
import { JsonFileStore } from '../../common/data/json-file-store';
import { JsonRepository } from '../../common/data/json-repository';

@Injectable()
export class TestDrivesRepository extends JsonRepository<TestDrive> {
  constructor(store: JsonFileStore) {
    super(store, { collection: 'test-drives', idPrefix: 'TD' });
  }
}
