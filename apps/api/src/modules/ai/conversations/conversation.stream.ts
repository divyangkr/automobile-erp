import { HttpException, Logger, StreamableFile } from '@nestjs/common';
import { PassThrough } from 'node:stream';
import type { ConversationStreamEvent, ConversationTurn } from '@erp/shared-types';
import type { OnProgress } from '../ai.orchestrator';

/** Asked for with the Accept header; one JSON event (ConversationStreamEvent) per line. */
export const STREAM_TYPE = 'application/x-ndjson';

/**
 * Sends an answer while it is being written. A failure before the first event is thrown, so it is an ordinary HTTP
 * error; a later one is the last event, as the status has already gone out. If the browser leaves, the answer is
 * still finished and stored.
 */
export async function streamTurn(run: (onProgress: OnProgress) => Promise<ConversationTurn>): Promise<StreamableFile> {
  const out = new PassThrough();
  out.on('error', () => undefined);
  let started = false;
  let start!: () => void;
  const first = new Promise<void>((resolve) => (start = resolve));
  const write = (event: ConversationStreamEvent) => {
    started = true;
    if (!out.destroyed) out.write(`${JSON.stringify(event)}\n`);
    start();
  };
  const finished = run(write)
    .then((data) => write({ type: 'done', data }))
    .catch((error: unknown) => {
      if (!started) throw error;
      if (!(error instanceof HttpException)) new Logger('ConversationStream').error(error instanceof Error ? error.stack : String(error));
      write(error instanceof HttpException ? { type: 'error', statusCode: error.getStatus(), message: error.message } : { type: 'error', statusCode: 500, message: 'An unexpected error occurred' });
    })
    .finally(() => out.end());
  await Promise.race([first, finished]);
  return new StreamableFile(out, { type: `${STREAM_TYPE}; charset=utf-8` });
}
