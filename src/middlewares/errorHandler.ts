import type { ErrorRequestHandler, RequestHandler } from 'express';
import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { AppError } from '../utils/AppError';

interface ErrorBody {
  message: string;
  details?: unknown;
}

interface ResolvedError {
  status: number;
  body: ErrorBody;
}

function isMongoDuplicateKeyError(err: unknown): err is { code: number; keyValue?: Record<string, unknown> } {
  return typeof err === 'object' && err !== null && 'code' in err && (err as { code: unknown }).code === 11000;
}

function isBodyParserSyntaxError(err: unknown): boolean {
  return (
    err instanceof SyntaxError &&
    typeof (err as { status?: unknown }).status === 'number' &&
    (err as { type?: unknown }).type === 'entity.parse.failed'
  );
}

/** Maps any thrown value to an HTTP status + JSON body. Exported for unit tests. */
export function resolveError(err: unknown): ResolvedError {
  if (err instanceof AppError) {
    const body: ErrorBody = { message: err.message };
    if (err.details !== undefined) body.details = err.details;
    return { status: err.statusCode, body };
  }

  if (err instanceof ZodError) {
    return {
      status: 400,
      body: {
        message: 'Validation failed',
        details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      },
    };
  }

  if (isBodyParserSyntaxError(err)) {
    return { status: 400, body: { message: 'Malformed JSON body' } };
  }

  if (err instanceof mongoose.Error.CastError) {
    return { status: 400, body: { message: `Invalid ${err.path}: ${String(err.value)}` } };
  }

  if (err instanceof mongoose.Error.ValidationError) {
    return {
      status: 400,
      body: {
        message: 'Validation failed',
        details: Object.values(err.errors).map((e) => ({ path: e.path, message: e.message })),
      },
    };
  }

  if (isMongoDuplicateKeyError(err)) {
    return {
      status: 409,
      body: { message: 'Duplicate resource', details: err.keyValue },
    };
  }

  return { status: 500, body: { message: 'Internal Server Error' } };
}

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(AppError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
};

// Express identifies error middleware by its 4-argument signature.
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  const { status, body } = resolveError(err);
  if (status >= 500 && process.env.NODE_ENV !== 'test') {
    console.error(err);
  }
  res.status(status).json(body);
};
