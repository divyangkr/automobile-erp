import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { JsonFileStore } from './json-file-store';
import { WriteLockInterceptor } from './write-lock.interceptor';

/** Provides the JSON file store to every module's repositories, and runs data changes one at a time. */
@Global()
@Module({
  providers: [JsonFileStore, { provide: APP_INTERCEPTOR, useClass: WriteLockInterceptor }],
  exports: [JsonFileStore],
})
export class DataModule {}
