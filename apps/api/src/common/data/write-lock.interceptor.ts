import { Injectable, SetMetadata, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { from, lastValueFrom, type Observable } from 'rxjs';
import { JsonFileStore } from './json-file-store';

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const SKIP_WRITE_LOCK = 'data:skipWriteLock';

/**
 * Leaves a controller or route out of the app-wide write queue. Only for routes that touch no business rule across
 * collections and may run long, such as AI replies (seconds of waiting on the model would hold up every other change).
 * Their own collection is still written one change at a time by the store.
 */
export const SkipWriteLock = () => SetMetadata(SKIP_WRITE_LOCK, true);

/** Puts one route of a @SkipWriteLock() controller back in the queue: it changes ERP records. */
export const UseWriteLock = () => SetMetadata(SKIP_WRITE_LOCK, false);

/**
 * Runs requests that change data one at a time, across the whole app.
 *
 * The JSON store locks each collection on its own, but business rules often check one collection and write another
 * (a vehicle held by one booking, one invoice per booking, payments within the balance). Without this, two requests
 * arriving together could both pass the check. Reads are not delayed.
 *
 * Each such request is also one transaction (JsonFileStore.transaction): a sale that writes a booking, a car and a
 * payment is kept whole or not at all. With PostgreSQL its unique rules also hold across servers.
 */
@Injectable()
export class WriteLockInterceptor implements NestInterceptor {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly reflector: Reflector,
    private readonly store: JsonFileStore,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const { method } = context.switchToHttp().getRequest<Request>();
    if (READ_METHODS.has(method)) return next.handle();
    if (this.reflector.getAllAndOverride<boolean>(SKIP_WRITE_LOCK, [context.getHandler(), context.getClass()])) return next.handle();
    const run = this.queue.then(() => this.store.transaction(() => lastValueFrom(next.handle(), { defaultValue: undefined })));
    this.queue = run.catch(() => undefined);
    return from(run);
  }
}
