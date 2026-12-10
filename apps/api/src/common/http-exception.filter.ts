import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { OptimisticLockVersionMismatchError } from 'typeorm';
import { isUniqueViolation } from './pg-errors.util';

/**
 * Translates known persistence/transport failures into precise HTTP
 * responses instead of undifferentiated 500s:
 * - Postgres 23505 unique violation      -> 409 (specific handlers map first)
 * - Postgres 22P02 invalid uuid/text     -> 400
 * - Postgres 23503 foreign-key violation -> 409
 * - Optimistic lock mismatch             -> 409
 * - Multer LIMIT_FILE_SIZE               -> 413
 * Everything else keeps Nest's default handling; unknown errors are logged
 * with their stack server-side and returned as a generic 500.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const payload =
        typeof body === 'string'
          ? { statusCode: status, message: body }
          : (body as Record<string, unknown>);
      response.status(status).json({
        statusCode: status,
        ...payload,
        ...(payload.statusCode === undefined ? {} : {}),
      });
      return;
    }

    const pgCode = this.postgresCode(exception);
    let status: HttpStatus | undefined;
    let message: string | undefined;

    if (exception instanceof OptimisticLockVersionMismatchError) {
      status = HttpStatus.CONFLICT;
      message = 'This record was modified by another user. Please reload and try again.';
    } else if (isUniqueViolation(exception) || pgCode === '23505') {
      status = HttpStatus.CONFLICT;
      message = 'A record with the same unique value already exists.';
    } else if (pgCode === '23503') {
      status = HttpStatus.CONFLICT;
      message = 'This operation conflicts with an existing related record.';
    } else if (pgCode === '22P02') {
      status = HttpStatus.BAD_REQUEST;
      message = 'Invalid identifier.';
    } else if (
      exception instanceof Error &&
      (exception as NodeJS.ErrnoException).code === 'LIMIT_FILE_SIZE'
    ) {
      status = HttpStatus.PAYLOAD_TOO_LARGE;
      message = 'Uploaded file is too large.';
    }

    if (status && message) {
      response.status(status).json({ statusCode: status, message });
      return;
    }

    this.logger.error(
      `Unhandled error on ${request.method} ${request.url}`,
      exception instanceof Error ? exception.stack : String(exception),
    );
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Internal server error',
    });
  }

  private postgresCode(error: unknown): string | undefined {
    if (!error || typeof error !== 'object') return undefined;
    const candidate = error as { code?: string; driverError?: { code?: string } };
    return candidate.driverError?.code ?? candidate.code;
  }
}
