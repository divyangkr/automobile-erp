import { Injectable } from '@nestjs/common';
import type { Invoice } from '@erp/shared-types';
import { JsonFileStore } from '../../common/data/json-file-store';
import { JsonRepository } from '../../common/data/json-repository';

@Injectable()
export class InvoicesRepository extends JsonRepository<Invoice> {
  constructor(store: JsonFileStore) {
    super(store, { collection: 'invoices', idPrefix: 'INV' });
  }
}
