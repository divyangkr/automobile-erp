import { Injectable } from '@nestjs/common';
import type { Payment } from '@erp/shared-types';
import { JsonFileStore } from '../../common/data/json-file-store';
import { JsonRepository } from '../../common/data/json-repository';

@Injectable()
export class PaymentsRepository extends JsonRepository<Payment> {
  constructor(store: JsonFileStore) {
    super(store, { collection: 'payments', idPrefix: 'PAY' });
  }
}
