import { Injectable } from '@nestjs/common';
import type { Quotation } from '@erp/shared-types';
import { JsonFileStore } from '../../common/data/json-file-store';
import { JsonRepository } from '../../common/data/json-repository';

@Injectable()
export class QuotationsRepository extends JsonRepository<Quotation> {
  constructor(store: JsonFileStore) {
    super(store, { collection: 'quotations', idPrefix: 'QTN' });
  }
}
