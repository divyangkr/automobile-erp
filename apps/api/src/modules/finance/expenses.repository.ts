import { Injectable } from '@nestjs/common';
import type { Expense } from '@erp/shared-types';
import { JsonFileStore } from '../../common/data/json-file-store';
import { JsonRepository } from '../../common/data/json-repository';

@Injectable()
export class ExpensesRepository extends JsonRepository<Expense> {
  constructor(store: JsonFileStore) {
    super(store, { collection: 'expenses', idPrefix: 'EXP' });
  }
}
