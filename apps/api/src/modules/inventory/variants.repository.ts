import { Injectable } from '@nestjs/common';
import type { VehicleVariant } from '@erp/shared-types';
import { JsonFileStore } from '../../common/data/json-file-store';
import { JsonRepository } from '../../common/data/json-repository';

@Injectable()
export class VariantsRepository extends JsonRepository<VehicleVariant> {
  constructor(store: JsonFileStore) {
    super(store, { collection: 'vehicle-variants', idPrefix: 'VAR' });
  }
}
