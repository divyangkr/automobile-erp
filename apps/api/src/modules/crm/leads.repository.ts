import { Injectable } from '@nestjs/common';
import type { Lead } from '@erp/shared-types';
import { JsonFileStore } from '../../common/data/json-file-store';
import { JsonRepository } from '../../common/data/json-repository';

@Injectable()
export class LeadsRepository extends JsonRepository<Lead> {
  constructor(store: JsonFileStore) {
    super(store, { collection: 'leads', idPrefix: 'LEAD' });
  }
}
