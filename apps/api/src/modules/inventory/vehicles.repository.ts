import { Injectable } from '@nestjs/common';
import type { Vehicle } from '@erp/shared-types';
import { JsonFileStore } from '../../common/data/json-file-store';
import { JsonRepository } from '../../common/data/json-repository';

@Injectable()
export class VehiclesRepository extends JsonRepository<Vehicle> {
  constructor(store: JsonFileStore) {
    super(store, { collection: 'vehicles', idPrefix: 'VEH' });
  }
}
