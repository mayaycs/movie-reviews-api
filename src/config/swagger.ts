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
  apis: [path.join(__dirname, '../routes/*.{ts,js}'), path.join(__dirname, '../app.{ts,js}')],
};

export const swaggerSpec = swaggerJsdoc(options);
