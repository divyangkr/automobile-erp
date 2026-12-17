import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { STATUS_CODES } from 'node:http';
import type { Request, Response } from 'express';
import type { ApiErrorResponse, FieldError } from '@erp/shared-types';

/** Nest wraps Express body-parser failures in an HttpException; the original error is its `cause`. */
function isInvalidJson(exception: HttpException): boolean {
  const cause: unknown = exception.cause;
  return typeof cause === 'object' && cause !== null && (cause as { type?: unknown }).type === 'entity.parse.failed';
}

function isFieldErrorList(value: unknown): value is FieldError[] {
  return Array.isArray(value) && value.every((d) => typeof d === 'object' && d !== null && 'field' in d && 'message' in d);
}

/**
 * Converts every thrown error into the shared ApiErrorResponse shape so the
 * web app can rely on a single error format. Unexpected errors are logged and
 * returned as a generic 500 without leaking internals.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    const request = http.getRequest<Request>();

    let statusCode: number = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'An unexpected error occurred';
    let details: FieldError[] | undefined;

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else if (typeof body === 'object' && body !== null && 'message' in body) {
        const raw = (body as { message: unknown }).message;
        message = Array.isArray(raw) ? raw.join('; ') : String(raw);
        const rawDetails = (body as { details?: unknown }).details;
        if (isFieldErrorList(rawDetails)) details = rawDetails;
      } else {
        message = exception.message;
      }
      // The parser's own message ("Unexpected token…") is not useful to users.
      if (isInvalidJson(exception)) message = 'The request body is not valid JSON';
    } else {
      this.logger.error(
        `Unhandled error on ${request.method} ${request.originalUrl}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    const payload: ApiErrorResponse = {
      statusCode,
      error: STATUS_CODES[statusCode] ?? 'Error',
      message,
      ...(details ? { details } : {}),
      path: request.originalUrl,
      timestamp: new Date().toISOString(),
    };

    response.status(statusCode).json(payload);
  }
}
