import { Injectable } from '@nestjs/common';
import type { AppNotification } from '@erp/shared-types';
import { JsonFileStore } from '../../common/data/json-file-store';
import { JsonRepository } from '../../common/data/json-repository';

@Injectable()
export class NotificationsRepository extends JsonRepository<AppNotification> {
  constructor(store: JsonFileStore) {
    super(store, { collection: 'notifications', idPrefix: 'NTF' });
  }
}
