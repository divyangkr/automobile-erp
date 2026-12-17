import { Injectable } from '@nestjs/common';
import type { Customer } from '@erp/shared-types';
import { JsonFileStore } from '../../common/data/json-file-store';
import { JsonRepository } from '../../common/data/json-repository';

@Injectable()
export class CustomersRepository extends JsonRepository<Customer> {
  constructor(store: JsonFileStore) {
    super(store, { collection: 'customers', idPrefix: 'CUS' });
  }

  /** Phones are stored as 10 digits (the validator normalises them), so an exact match finds duplicates. */
  async findByPhone(phone: string): Promise<Customer | undefined> {
    return (await this.findAll()).find((customer) => customer.phone === phone);
  }
}
