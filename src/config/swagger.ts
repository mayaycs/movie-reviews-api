import path from 'path';
import swaggerJsdoc from 'swagger-jsdoc';

const options: swaggerJsdoc.Options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Movie Reviews API',
      version: '1.0.0',
      description: 'REST API for movies and user reviews.',
    },
    servers: [{ url: '/' }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
      schemas: {
        Error: {
          type: 'object',
          properties: {
            message: { type: 'string' },
            details: {},
          },
          required: ['message'],
        },
      },
    },
  },
  // Works both from src/ (ts) and dist/ (compiled js).
  apis: [globPath('../routes/*.{ts,js}'), globPath('../app.{ts,js}')],
};

/** Glob patterns need forward slashes: on Windows a `\*` would be read as an escaped literal `*`. */
function globPath(relative: string): string {
  return path.join(__dirname, relative).split(path.sep).join('/');
}

export const swaggerSpec = swaggerJsdoc(options);
