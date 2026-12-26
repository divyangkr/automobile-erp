import { Injectable } from '@nestjs/common';
import type { FounderNote } from '@erp/shared-types';
import { JsonFileStore } from '../../../common/data/json-file-store';
import { JsonRepository } from '../../../common/data/json-repository';

@Injectable()
export class FounderNotesRepository extends JsonRepository<FounderNote> {
  constructor(store: JsonFileStore) {
    super(store, { collection: 'founder-notes', idPrefix: 'FN' });
  }
}
