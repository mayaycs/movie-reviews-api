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

  it('maps unknown errors to a generic 500 without leaking internals', () => {
    expect(resolveError(new Error('secret db password'))).toEqual({
      status: 500,
      body: { message: 'Internal Server Error' },
    });
    expect(resolveError('a string').status).toBe(500);
  });
});
