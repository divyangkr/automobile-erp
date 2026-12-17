import { Injectable } from '@nestjs/common';
import type { PurchaseOrder } from '@erp/shared-types';
import { JsonFileStore } from '../../common/data/json-file-store';
import { JsonRepository } from '../../common/data/json-repository';

@Injectable()
export class PurchaseOrdersRepository extends JsonRepository<PurchaseOrder> {
  constructor(store: JsonFileStore) {
    super(store, { collection: 'purchase-orders', idPrefix: 'PO' });
  }
}
