/**
 * Operational error with an HTTP status code. Services throw these; the
 * centralized error handler turns them into JSON responses.
 */
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly details?: unknown;

  constructor(statusCode: number, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.details = details;
  }

  static badRequest(message = 'Bad Request', details?: unknown): AppError {
    return new AppError(400, message, details);
  }

  static unauthorized(message = 'Unauthorized'): AppError {
    return new AppError(401, message);
  }

  static forbidden(message = 'Forbidden'): AppError {
    return new AppError(403, message);
  }

  static notFound(message = 'Not Found'): AppError {
    return new AppError(404, message);
  }

  static conflict(message = 'Conflict'): AppError {
    return new AppError(409, message);
  }
}
