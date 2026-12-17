import { Injectable } from '@nestjs/common';
import type { AttendanceRecord } from '@erp/shared-types';
import { JsonFileStore } from '../../common/data/json-file-store';
import { JsonRepository } from '../../common/data/json-repository';

@Injectable()
export class AttendanceRepository extends JsonRepository<AttendanceRecord> {
  constructor(store: JsonFileStore) {
    super(store, { collection: 'attendance', idPrefix: 'ATT' });
  }
}
