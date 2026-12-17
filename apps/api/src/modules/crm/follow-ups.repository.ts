import { Injectable } from '@nestjs/common';
import type { FollowUp } from '@erp/shared-types';
import { JsonFileStore } from '../../common/data/json-file-store';
import { JsonRepository } from '../../common/data/json-repository';

@Injectable()
export class FollowUpsRepository extends JsonRepository<FollowUp> {
  constructor(store: JsonFileStore) {
    super(store, { collection: 'follow-ups', idPrefix: 'FUP' });
  }
}
