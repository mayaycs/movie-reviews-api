import SwaggerParser from '@apidevtools/swagger-parser';
import type { OpenAPI } from 'openapi-types';
import { swaggerSpec } from '../../config/swagger';

interface SchemaObject {
  type?: string;
  allOf?: unknown[];
  properties?: Record<string, { $ref?: string; type?: string }>;
}

const schemas = (swaggerSpec as { components: { schemas: Record<string, SchemaObject> } }).components.schemas;

describe('OpenAPI spec', () => {
  it('is a valid OpenAPI 3.0 document with all $refs resolvable', async () => {
    // validate() mutates its input while dereferencing, so give it a copy.
    const api = await SwaggerParser.validate(structuredClone(swaggerSpec) as OpenAPI.Document);
    expect(api).toHaveProperty('openapi', '3.0.0');
  });

  it('documents the populated review author as an object, not a merged string/object', () => {
    const reviewWithAuthor = schemas.ReviewWithAuthor;
    expect(reviewWithAuthor.allOf).toBeUndefined();
    expect(reviewWithAuthor.type).toBe('object');
    expect(reviewWithAuthor.properties?.userId).toEqual({ $ref: '#/components/schemas/ReviewAuthor' });
    expect(schemas.ReviewAuthor.type).toBe('object');
    expect(Object.keys(schemas.ReviewAuthor.properties ?? {})).toEqual(['_id', 'email']);
  });
});
