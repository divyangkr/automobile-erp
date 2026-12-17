import { Injectable } from '@nestjs/common';
import type { Registration } from '@erp/shared-types';
import { JsonFileStore } from '../../common/data/json-file-store';
import { JsonRepository } from '../../common/data/json-repository';

@Injectable()
export class RegistrationsRepository extends JsonRepository<Registration> {
  constructor(store: JsonFileStore) {
    super(store, { collection: 'registrations', idPrefix: 'REG' });
  }
}
