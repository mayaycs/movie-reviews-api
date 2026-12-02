import mongoose from 'mongoose';
import { z } from 'zod';
import { resolveError } from '../../middlewares/errorHandler';
import { AppError } from '../../utils/AppError';

describe('resolveError', () => {
  it.each([
    [AppError.badRequest(), 400],
    [AppError.unauthorized(), 401],
    [AppError.forbidden(), 403],
    [AppError.notFound(), 404],
    [AppError.conflict(), 409],
  ])('maps AppError to its status code (%#)', (err, status) => {
    expect(resolveError(err)).toEqual({ status, body: { message: err.message } });
  });

  it('includes AppError details when provided', () => {
    expect(resolveError(AppError.badRequest('bad', { field: 'x' })).body).toEqual({
      message: 'bad',
      details: { field: 'x' },
    });
  });

  it('maps ZodError to 400 with issue details', () => {
    const result = z.object({ title: z.string() }).safeParse({});
    if (result.success) throw new Error('expected failure');
    const { status, body } = resolveError(result.error);
    expect(status).toBe(400);
    expect(body.message).toBe('Validation failed');
    expect(body.details).toEqual([expect.objectContaining({ path: 'title' })]);
  });

  it('maps Mongoose CastError to 400', () => {
    const err = new mongoose.Error.CastError('ObjectId', 'not-an-id', '_id');
    expect(resolveError(err).status).toBe(400);
  });

  it('maps Mongoose ValidationError to 400', () => {
    const err = new mongoose.Error.ValidationError();
    expect(resolveError(err).status).toBe(400);
  });

  it('maps Mongo duplicate key error to 409', () => {
    const err = Object.assign(new Error('dup'), { code: 11000, keyValue: { email: 'a@b.c' } });
    expect(resolveError(err)).toEqual({
      status: 409,
      body: { message: 'Duplicate resource', details: { email: 'a@b.c' } },
    });
  });

  it.each([
    ['status', 413, 'request entity too large'],
    ['statusCode', 415, 'unsupported charset "UTF-7"'],
  ])('passes through a 4xx carried on `%s` (%d)', (key, code, message) => {
    const err = Object.assign(new Error(message), { [key]: code, expose: true });
    expect(resolveError(err)).toEqual({ status: code, body: { message } });
  });

  it('hides the message of a 4xx error not marked as exposable', () => {
    const err = Object.assign(new Error('internal detail'), { status: 400 });
    expect(resolveError(err)).toEqual({ status: 400, body: { message: 'Bad Request' } });
  });

  it('does not pass through 5xx or bogus status values', () => {
    expect(resolveError(Object.assign(new Error('x'), { status: 503, expose: true })).status).toBe(500);
    expect(resolveError(Object.assign(new Error('x'), { status: '413' })).status).toBe(500);
    expect(resolveError(Object.assign(new Error('x'), { statusCode: 200 })).status).toBe(500);
  });

  it('maps unknown errors to a generic 500 without leaking internals', () => {
    expect(resolveError(new Error('secret db password'))).toEqual({
      status: 500,
      body: { message: 'Internal Server Error' },
    });
    expect(resolveError('a string').status).toBe(500);
  });
});
