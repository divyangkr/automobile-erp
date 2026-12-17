import { Injectable } from '@nestjs/common';
import type { GstRate } from '@erp/shared-types';
import { JsonFileStore } from '../../common/data/json-file-store';
import { JsonRepository } from '../../common/data/json-repository';

@Injectable()
export class GstRatesRepository extends JsonRepository<GstRate> {
  constructor(store: JsonFileStore) {
    super(store, { collection: 'gst-rates', idPrefix: 'GST' });
  }
}
