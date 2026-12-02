import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { z } from 'zod';
import { createApp } from '../../app';
import { errorHandler } from '../../middlewares/errorHandler';
import { validate } from '../../middlewares/validate';
import { AppError } from '../../utils/AppError';

describe('App infrastructure', () => {
  const app = createApp();

  it('is connected to the in-memory MongoDB', () => {
    expect(mongoose.connection.readyState).toBe(mongoose.ConnectionStates.connected);
  });

  it('GET /health returns 200 with db status', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', db: 'connected' });
  });

  it('serves Swagger UI at /api-docs', async () => {
    const res = await request(app).get('/api-docs/');
    expect(res.status).toBe(200);
    expect(res.text).toContain('swagger-ui');
  });

  it('serves an OpenAPI 3 spec with bearerAuth', async () => {
    const res = await request(app).get('/api-docs.json');
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.0.0');
    expect(res.body.components.securitySchemes.bearerAuth).toMatchObject({ type: 'http', scheme: 'bearer' });
    expect(res.body.paths).toHaveProperty('/health');
  });

  it('returns 404 JSON for unknown routes', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.message).toMatch(/Route not found/);
  });

  it('returns 400 for malformed JSON bodies', async () => {
    const res = await request(app).post('/api/anything').set('Content-Type', 'application/json').send('{"bad json');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ message: 'Malformed JSON body' });
  });

  it('returns 413 (not 500) for a JSON body over the size limit', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ email: 'a@b.co', password: 'x'.repeat(200 * 1024) }));
    expect(res.status).toBe(413);
    expect(res.body).toEqual({ message: 'request entity too large' });
  });

  it('returns 415 (not 500) for an unsupported body charset', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .set('Content-Type', 'application/json; charset=latin1')
      .send('{}');
    expect(res.status).toBe(415);
    expect(res.body).toEqual({ message: 'unsupported charset "LATIN1"' });
  });
});

describe('Error handler + validate middleware wiring', () => {
  const app = express();
  app.use(express.json());
  app.post(
    '/items/:id',
    validate({
      params: z.object({ id: z.string().length(3) }),
      query: z.object({ page: z.coerce.number().int().min(1).default(1) }),
      body: z.object({ name: z.string().min(1) }),
    }),
    (req, res) => {
      res.json({ params: req.params, query: req.query, body: req.body });
    },
  );
  app.get('/boom', async () => {
    throw AppError.forbidden('nope');
  });
  app.get('/crash', async () => {
    throw new Error('unexpected');
  });
  app.use(errorHandler);

  it('passes parsed/coerced values to the handler', async () => {
    const res = await request(app).post('/items/abc?page=2').send({ name: 'x', extra: 'stripped' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ params: { id: 'abc' }, query: { page: 2 }, body: { name: 'x' } });
  });

  it('returns 400 when the body is invalid', async () => {
    const res = await request(app).post('/items/abc').send({});
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Validation failed');
  });

  it('returns 400 when params or query are invalid', async () => {
    expect((await request(app).post('/items/toolong').send({ name: 'x' })).status).toBe(400);
    expect((await request(app).post('/items/abc?page=0').send({ name: 'x' })).status).toBe(400);
  });

  it('forwards errors thrown in async handlers (Express 5)', async () => {
    const res = await request(app).get('/boom');
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ message: 'nope' });
  });

  it('returns 500 for unexpected errors', async () => {
    const res = await request(app).get('/crash');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ message: 'Internal Server Error' });
  });
});
