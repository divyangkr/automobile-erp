import { Injectable } from '@nestjs/common';
import type { Booking } from '@erp/shared-types';
import { JsonFileStore } from '../../common/data/json-file-store';
import { JsonRepository } from '../../common/data/json-repository';

@Injectable()
export class BookingsRepository extends JsonRepository<Booking> {
  constructor(store: JsonFileStore) {
    super(store, { collection: 'bookings', idPrefix: 'BKG' });
  }
}
