import { Injectable } from '@nestjs/common';
import type { User } from '@erp/shared-types';
import { JsonFileStore } from '../../common/data/json-file-store';
import { JsonRepository } from '../../common/data/json-repository';

/** A user as stored. Only the API sees `passwordHash`; use `toUser` before returning a user. */
export interface UserRecord extends User {
  passwordHash: string;
}

export function toUser(record: UserRecord): User {
  const { passwordHash: _passwordHash, ...user } = record;
  return user;
}

@Injectable()
export class UsersRepository extends JsonRepository<UserRecord> {
  constructor(store: JsonFileStore) {
    super(store, { collection: 'users', idPrefix: 'USR' });
  }

  async findByEmail(email: string): Promise<UserRecord | undefined> {
    const normalised = email.trim().toLowerCase();
    const users = await this.findAll();
    return users.find((user) => user.email === normalised);
  }
}
